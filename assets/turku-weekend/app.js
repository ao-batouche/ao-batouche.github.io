(() => {
  'use strict';
  const ASSETS = '/assets/turku-weekend/';
  const STORAGE_KEY = 'turku-family-2026-shared-draft-v1';
  const DEVICE_KEY = 'turku-family-2026-v2';
  const LEGACY_KEY = 'turku-family-2026-v1';
  const $ = id => document.getElementById(id);
  const clone = value => JSON.parse(JSON.stringify(value));
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const euro = value => new Intl.NumberFormat('en-IE', {style:'currency',currency:'EUR',maximumFractionDigits:2}).format(value).replace('.00','');
  const mapUrl = query => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
  const directions = query => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(query);
  const link = (label, url) => url ? `<a href="${escape(url)}" target="_blank" rel="noopener">${escape(label)} ↗</a>` : '';
  const colors = ['#08635c','#ba4938','#79559c','#3679a0','#8c6225','#527337'];
  let defaults, plan, day = 'sat', mapFilter = 'all', hideDone = false;
  let map, markerLayer, editing, returnFocus, undoChanges, toastTimer, lockedScroll = null;
  const touchScreen = window.matchMedia('(pointer:coarse)').matches;
  let mapGestures = !touchScreen;
  let apiUrl = '', revision = '', sharedBase, dirty = false, saving = false, fetching = false, connected = false, redrawPending = false, saveTimer;
  const {validatePlan,diffPlans,applyChanges} = window.TurkuPlanData;
  const labels = {itinerary:'activity',packing:'checklist item',restaurants:'food option',budget:'expense',places:'map place',stay:'accommodation'};

  function setSaveStatus(text, error = false) {
    $('save-status').textContent = text;
    $('save-status').classList.toggle('error',error);
  }
  function storeDraft() {
    try { localStorage.setItem(STORAGE_KEY,JSON.stringify({base:sharedBase,plan,revision,dirty})); }
    catch { /* The shared JSON remains the source of truth when local storage is unavailable. */ }
  }
  function save(preserveUndo = false) {
    if (!preserveUndo) {
      undoChanges = null;
      if (!$('undo-button').hidden) { $('undo-button').hidden = true; $('toast').hidden = true; }
    }
    dirty = true;
    storeDraft();
    setSaveStatus(apiUrl ? 'Saving changes…' : 'Shared saving pending',!apiUrl);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave,450);
    return true;
  }
  async function apiRequest(method, body, keepalive = false) {
    if (!apiUrl) throw new Error('Shared saving is not configured.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),12000);
    try {
      const response = await fetch(apiUrl,{method,mode:'cors',credentials:'omit',cache:'no-store',signal:controller.signal,keepalive,headers:body ? {'Content-Type':'application/json'} : {},body:body ? JSON.stringify(body) : undefined});
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { const error = new Error(result.error || 'Shared saving is temporarily unavailable.'); error.status = response.status; throw error; }
      if (typeof result.revision !== 'string') throw new Error('Invalid shared-plan response.');
      return {plan:validatePlan(result.plan),revision:result.revision};
    } finally { clearTimeout(timeout); }
  }
  function canRedraw() {
    return !document.querySelector('dialog[open]') && !document.activeElement?.matches('input,textarea,select');
  }
  function redrawSharedPlan() {
    if (!canRedraw()) { redrawPending = true; updateStats(); return; }
    redrawPending = false;
    const focused = document.activeElement;
    const action = focused?.dataset?.action, type = focused?.dataset?.type, id = focused?.dataset?.id;
    renderAll(false);
    if (action && type) restoreFocus(type,id,action);
  }
  function rebaseChanges(remote, changes) {
    const kept = changes.filter(change => {
      if (change.action !== 'upsert' || change.create) return true;
      return remote[change.collection]?.some(item => item.id === change.id);
    });
    if (kept.length !== changes.length) notify('An item was removed on another device. Its removal has been kept.');
    return applyChanges(remote,kept);
  }
  async function refreshSharedPlan() {
    if (!apiUrl || fetching || saving || document.hidden) return;
    fetching = true;
    try {
      const remote = await apiRequest('GET');
      const changes = diffPlans(sharedBase,plan);
      sharedBase = clone(remote.plan);
      plan = rebaseChanges(remote.plan,changes);
      revision = remote.revision;
      connected = true;
      dirty = diffPlans(sharedBase,plan).length > 0;
      storeDraft();
      if (dirty) { setSaveStatus('Saving changes…'); clearTimeout(saveTimer); saveTimer = setTimeout(flushSave,0); }
      else setSaveStatus('Saved for everyone');
      redrawSharedPlan();
    } catch {
      setSaveStatus(dirty ? 'Offline · changes waiting to save' : 'Shared plan unavailable · retrying',true);
    } finally { fetching = false; }
  }
  async function flushSave(options = {}) {
    clearTimeout(saveTimer);
    if (!dirty || saving || !apiUrl) return;
    if (fetching) { saveTimer = setTimeout(flushSave,100); return; }
    if (!connected) { await refreshSharedPlan(); return; }
    saving = true;
    const sentPlan = clone(plan);
    const changes = diffPlans(sharedBase,sentPlan);
    if (!changes.length) { saving = false; dirty = false; storeDraft(); setSaveStatus('Saved for everyone'); return; }
    setSaveStatus('Saving changes…');
    try {
      const response = await apiRequest('PATCH',{baseRevision:revision,changes},options.keepalive === true);
      const laterChanges = diffPlans(sentPlan,plan);
      sharedBase = clone(response.plan);
      plan = rebaseChanges(response.plan,laterChanges);
      revision = response.revision;
      dirty = diffPlans(sharedBase,plan).length > 0;
      storeDraft();
      if (dirty) { setSaveStatus('Saving changes…'); saveTimer = setTimeout(flushSave,0); }
      else setSaveStatus('Saved for everyone');
      redrawSharedPlan();
    } catch (error) {
      storeDraft();
      setSaveStatus('Not saved yet · retrying',true);
      if (error.status === 409) {
        connected = false;
        saveTimer = setTimeout(refreshSharedPlan,300);
      } else saveTimer = setTimeout(flushSave,10000);
    } finally { saving = false; }
  }
  async function loadSharedPlan() {
    sharedBase = clone(defaults);
    plan = clone(defaults);
    let hasDraft = false;
    try {
      const draft = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (draft) {
        sharedBase = validatePlan(draft.base);
        plan = validatePlan(draft.plan);
        revision = typeof draft.revision === 'string' ? draft.revision : '';
        dirty = diffPlans(sharedBase,plan).length > 0;
        hasDraft = true;
      }
    } catch { /* Invalid device drafts never replace the shared JSON. */ }
    if (!apiUrl) {
      if (!hasDraft) {
        try {
          const previous = localStorage.getItem(DEVICE_KEY), legacy = localStorage.getItem(LEGACY_KEY);
          if (previous) plan = validatePlan(JSON.parse(previous));
          else if (legacy) plan = migrateLegacy(JSON.parse(legacy));
        } catch { /* The original is available if device data is unreadable. */ }
      }
      dirty = diffPlans(sharedBase,plan).length > 0;
      storeDraft();
      setSaveStatus('Shared saving pending',true);
      $('load-error').textContent = 'The shared save service is being connected. For now, changes are kept on this device and will be synced once the service is available.';
      $('load-error').hidden = false;
      document.querySelector('.save-info-card > p').textContent = 'Edits are kept on this device while the shared save service is being connected.';
      return;
    }
    try {
      const remote = await apiRequest('GET');
      // Bring existing device-only progress along only while the shared file is
      // still the original plan; an old browser must not overwrite newer edits.
      if (!hasDraft && JSON.stringify(remote.plan) === JSON.stringify(defaults)) {
        try {
          const previous = localStorage.getItem(DEVICE_KEY), legacy = localStorage.getItem(LEGACY_KEY);
          if (previous) plan = validatePlan(JSON.parse(previous));
          else if (legacy) plan = migrateLegacy(JSON.parse(legacy));
        } catch { /* Keep the shared original if old browser data is unreadable. */ }
      }
      const changes = diffPlans(sharedBase,plan);
      sharedBase = clone(remote.plan);
      plan = rebaseChanges(remote.plan,changes);
      revision = remote.revision;
      connected = true;
      dirty = diffPlans(sharedBase,plan).length > 0;
      storeDraft();
      setSaveStatus(dirty ? 'Saving existing changes…' : 'Saved for everyone');
      if (dirty) saveTimer = setTimeout(flushSave,0);
    } catch {
      setSaveStatus('Shared plan unavailable · retrying',true);
    }
  }
  function notify(message, undo = false) {
    clearTimeout(toastTimer);
    $('toast-message').textContent = message;
    $('undo-button').hidden = !undo;
    $('toast').hidden = false;
    if (!undo) toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6500);
  }
  function actions(type, item, reorder = false) {
    const name = item.title || item.name;
    return `<div class="item-actions">${reorder ? `<button class="icon-button" data-action="move-up" data-type="${type}" data-id="${escape(item.id)}" aria-label="Move ${escape(name)} earlier" title="Move earlier">${icon('up')}</button><button class="icon-button" data-action="move-down" data-type="${type}" data-id="${escape(item.id)}" aria-label="Move ${escape(name)} later" title="Move later">${icon('down')}</button>` : ''}<button class="icon-button" data-action="edit" data-type="${type}" data-id="${escape(item.id)}" aria-label="Edit ${escape(name)}" title="Edit">${icon('edit')}</button><button class="icon-button danger" data-action="remove" data-type="${type}" data-id="${escape(item.id)}" aria-label="Remove ${escape(name)}" title="Remove">${icon('trash')}</button></div>`;
  }
  function renderItinerary(printing = false) {
    const items = printing ? [...plan.itinerary.filter(item => item.day === 'sat'),...plan.itinerary.filter(item => item.day === 'sun')] : plan.itinerary.filter(item => item.day === day);
    const visible = items.filter(item => printing || !hideDone || !item.done);
    let lastDay;
    $('itinerary-list').innerHTML = visible.map(item => {
      const heading = printing && lastDay !== item.day ? `<h3 class="print-day">${item.day === 'sat' ? 'Saturday · 5 December' : 'Sunday · 6 December'}</h3>` : '';
      lastDay = item.day;
      return `${heading}<article class="stop ${item.done ? 'done' : ''} ${item.tag ? 'priority' : ''}"><label class="stop-check"><input type="checkbox" data-check="itinerary" data-id="${escape(item.id)}" aria-label="Complete ${escape(item.title)}" ${item.done ? 'checked' : ''}></label><div><div class="stop-top"><time class="stop-time">${escape(item.time)}</time>${item.tag ? `<span class="stop-tag">${escape(item.tag)}</span>` : ''}</div><h4 class="stop-title">${escape(item.title)}</h4><p>${escape(item.description)}</p><div class="row-bottom"><div class="inline-links">${link('Directions',item.query ? directions(item.query) : '')}${item.placeId ? `<button class="text-button" data-action="locate" data-id="${escape(item.placeId)}">See on map</button>` : ''}${link('Details',item.url)}</div>${actions('itinerary',item,true)}</div></div></article>`;
    }).join('') || `<p class="empty">${items.length ? 'All done for this day. Time for a little celebration! 🎉' : 'A lovely blank day. Add your first little adventure.'}</p>`;
    $('day-title').textContent = day === 'sat' ? 'Saturday · castles + Christmas lights' : 'Sunday · ships + tiny adventures';
    $('day-count').textContent = `${items.filter(item => item.done).length}/${items.length} enjoyed`;
    document.querySelectorAll('[data-day]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.day === day)));
    $('hide-done').textContent = hideDone ? 'Show completed' : 'Hide completed';
    $('hide-done').setAttribute('aria-pressed',String(hideDone));
  }
  function renderPacking() {
    for (const group of ['prep','gear']) {
      const items = plan.packing.filter(item => item.group === group);
      $(group + '-list').innerHTML = items.map(item => `<div class="check-row ${item.done ? 'done' : ''}"><label><input type="checkbox" data-check="packing" data-id="${escape(item.id)}" ${item.done ? 'checked' : ''}><span>${escape(item.title)}</span></label>${actions('packing',item)}</div>`).join('') || '<p class="empty">All clear here. Add an item whenever you need one.</p>';
    }
  }
  function renderFood() {
    $('restaurant-list').innerHTML = plan.restaurants.map(item => `<article class="food-row ${item.confirmed ? 'confirmed' : ''}"><h4 class="food-name">${escape(item.name)}</h4><p>${escape(item.description)}</p><div class="row-bottom"><div class="inline-links">${link('Find + check hours',mapUrl(item.query || item.name))}${link('Details',item.url)}</div>${actions('restaurants',item)}</div><label class="halal-check"><input type="checkbox" data-check="restaurants" data-id="${escape(item.id)}" ${item.confirmed ? 'checked' : ''}><span>I’ve confirmed a halal meal + opening hours</span></label></article>`).join('') || '<p class="empty">Found somewhere delicious? Add it to the list.</p>';
  }
  function renderStay() {
    $('stay-name').textContent = plan.stay.name;
    $('stay-description').textContent = plan.stay.description;
    $('stay-links').innerHTML = link('Location',plan.stay.query ? mapUrl(plan.stay.query) : '') + link('Booking details',plan.stay.url);
  }
  function renderBudget() {
    $('budget-list').innerHTML = plan.budget.map(item => `<div class="budget-row"><label><input type="checkbox" data-check="budget" data-id="${escape(item.id)}" ${item.included ? 'checked' : ''}><span>${escape(item.name)}</span></label><div class="amount-input"><span aria-hidden="true">€</span><input type="number" min="0" max="1000000" step="0.01" inputmode="decimal" data-amount="${escape(item.id)}" value="${item.amount}" aria-label="Amount in euros for ${escape(item.name)}"></div>${actions('budget',item)}</div>`).join('') || '<p class="empty">No expenses yet. Add one to start your budget.</p>';
  }
  function updateStats() {
    const activities = plan.itinerary.filter(item => item.done).length, packed = plan.packing.filter(item => item.done).length;
    $('trip-count').textContent = `${activities} of ${plan.itinerary.length} enjoyed`;
    $('pack-count').textContent = `${packed} of ${plan.packing.length} checked`;
    $('trip-progress').value = plan.itinerary.length ? activities / plan.itinerary.length * 100 : 0;
    $('pack-progress').value = plan.packing.length ? packed / plan.packing.length * 100 : 0;
    const included = plan.budget.filter(item => item.included), total = included.reduce((sum,item) => sum + item.amount,0);
    const formattedTotal = euro(total);
    $('budget-total').textContent = $('budget-stat').textContent = formattedTotal;
    $('budget-total').style.setProperty('--amount-length',String(formattedTotal.length));
    $('expense-chart').innerHTML = included.map((item,index) => `<i style="background:${colors[index % colors.length]};width:${total ? item.amount / total * 100 : 0}%"></i>`).join('');
    $('expense-key').innerHTML = included.map((item,index) => `<span><i style="background:${colors[index % colors.length]}"></i>${escape(item.name)} · ${euro(item.amount)}</span>`).join('');
  }
  function initializeMap() {
    try {
      if (!window.L) throw new Error('Leaflet unavailable');
      $('map').innerHTML = '';
      map = L.map('map',{scrollWheelZoom:false}).setView([60.447,22.26],13);
      // OSM requires a genuine Referer. Send the origin only, keeping this
      // unlisted page's path out of cross-origin map requests.
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:19,referrerPolicy:'strict-origin',
        attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(map);
      tiles.on('tileerror',() => { $('map-error').hidden = false; });
      markerLayer = L.layerGroup().addTo(map);
      updateMapGestures();
    } catch {
      map = null;
      $('map').innerHTML = '<p class="empty">The interactive map isn’t available. Use a place’s Directions link to open Google Maps.</p>';
    }
  }
  function updateMapGestures() {
    if (!map || !touchScreen) return;
    for (const handler of ['dragging','touchZoom','doubleClickZoom','boxZoom','tapHold']) {
      if (map[handler]) map[handler][mapGestures ? 'enable' : 'disable']();
    }
    $('map').classList.toggle('touch-scroll',!mapGestures);
    $('map-interaction').hidden = false;
    $('map-interaction').setAttribute('aria-pressed',String(mapGestures));
    $('map-interaction').textContent = mapGestures ? 'Done moving map' : 'Move + zoom map';
    $('map-gesture-hint').hidden = false;
    $('map-gesture-hint').textContent = mapGestures ? 'Map gestures are on. Tap “Done moving map” to scroll freely again.' : 'Scroll past the map freely. Tap “Move + zoom map” to pan or pinch.';
  }
  function syncVisualViewport() {
    const viewport = window.visualViewport;
    document.documentElement.style.setProperty('--visible-height',`${viewport ? viewport.height : window.innerHeight}px`);
    document.documentElement.style.setProperty('--visible-top',`${viewport ? viewport.offsetTop : 0}px`);
  }
  function lockPage() {
    if (lockedScroll !== null) return;
    lockedScroll = window.scrollY;
    document.body.style.setProperty('--locked-scroll-top',`-${lockedScroll}px`);
    document.body.classList.add('modal-open');
    syncVisualViewport();
  }
  function unlockPage() {
    if (document.querySelector('dialog[open]') || lockedScroll === null) return;
    const top = lockedScroll;
    lockedScroll = null;
    document.body.classList.remove('modal-open');
    document.body.style.removeProperty('--locked-scroll-top');
    window.scrollTo({top,left:0,behavior:'instant'});
  }
  function renderPlaces(refit = true) {
    const visible = plan.places.filter(place => mapFilter === 'all' || place.group === mapFilter);
    document.querySelectorAll('[data-filter]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.filter === mapFilter)));
    $('map-list').innerHTML = visible.map(place => `<div class="map-row"><div class="map-row-main"><span class="pin-label ${place.group}">${escape(place.label)}</span><button class="text-button" data-action="locate" data-id="${escape(place.id)}">${escape(place.name)}</button></div><div class="row-bottom"><div class="inline-links">${link('Directions',directions(place.query || place.name + ', Turku'))}</div>${actions('places',place)}</div></div>`).join('') || '<p class="empty">No places in this view. Add a favourite spot.</p>';
    if (!map) return;
    markerLayer.clearLayers();
    const located = visible.filter(place => place.lat !== null && place.lng !== null);
    for (const place of located) {
      const marker = L.marker([place.lat,place.lng],{title:place.name,icon:L.divIcon({html:`<span class="mapmarker ${place.group}">${escape(place.label)}</span>`,iconSize:touchScreen ? [44,44] : [31,31],iconAnchor:touchScreen ? [22,22] : [15,15]})});
      marker.placeId = place.id;
      marker.bindPopup(`<b>${escape(place.name)}</b><br>${link('Directions',directions(place.query || `${place.lat},${place.lng}`))}`);
      markerLayer.addLayer(marker);
    }
    if (refit && located.length) map.fitBounds(located.map(place => [place.lat,place.lng]),{padding:[35,35],maxZoom:15,animate:false});
  }
  function locate(id) {
    const place = plan.places.find(item => item.id === id);
    if (!place) return;
    if (!map || place.lat === null || place.lng === null) {
      window.open(mapUrl(place.query || place.name + ', Turku'),'_blank','noopener');
      return;
    }
    if (mapFilter !== 'all' && place.group !== mapFilter) { mapFilter = 'all'; renderPlaces(false); }
    $('map-section').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
    map.setView([place.lat,place.lng],16,{animate:false});
    markerLayer.eachLayer(marker => { if (marker.placeId === id) marker.openPopup(); });
  }
  function renderAll(refitMap = true) {
    const titleParts = plan.trip.title.split(',');
    $('hero-title').innerHTML = titleParts.length === 2 ? `${escape(titleParts[0])},<br> <em>${escape(titleParts[1].trim())}</em><span class="title-spark" aria-hidden="true">✳</span>` : escape(plan.trip.title);
    $('trip-subtitle').textContent = plan.trip.subtitle;
    $('trip-description').textContent = plan.trip.description;
    $('departure').textContent = 'From ' + plan.trip.departure;
    $('travelers').textContent = plan.trip.travelers;
    $('notes-input').value = plan.notes;
    renderItinerary(); renderPacking(); renderFood(); renderStay(); renderBudget(); renderPlaces(refitMap); updateStats();
  }
  function restoreFocus(type,id,action = 'edit') {
    const target = document.querySelector(`[data-action="${action}"][data-type="${type}"][data-id="${CSS.escape(id || '')}"]`) || document.querySelector(`[data-action="add"][data-type="${type}"]`);
    if (target) target.focus({preventScroll:true});
  }
  function inputField(name,label,value = '',options = {}) {
    const {type = 'text',full = false,required = false,max = 200,note = '',min,step} = options;
    const attrs = `name="${name}" id="field-${name}" ${required ? 'required' : ''} ${note ? `aria-describedby="hint-${name}"` : ''}`;
    let control;
    if (type === 'textarea') control = `<textarea ${attrs} maxlength="${max}">${escape(value)}</textarea>`;
    else if (type === 'checkbox') control = `<input ${attrs} type="checkbox" ${value ? 'checked' : ''}>`;
    else control = `<input ${attrs} type="${type}" value="${escape(value)}" ${type !== 'number' && type !== 'time' ? `maxlength="${max}"` : ''} ${min !== undefined ? `min="${min}"` : ''} ${step ? `step="${step}"` : ''} ${type === 'number' && name === 'amount' ? 'max="1000000"' : ''}>`;
    if (type === 'checkbox') return `<label class="field ${full ? 'full' : ''} checkbox-field" for="field-${name}">${control}<span>${label}</span></label>`;
    return `<div class="field ${full ? 'full' : ''}"><label for="field-${name}">${label}</label>${control}${note ? `<small id="hint-${name}">${note}</small>` : ''}</div>`;
  }
  function selectField(name,label,value,options) {
    return `<label class="field" for="field-${name}"><span>${label}</span><select name="${name}" id="field-${name}">${options.map(([key,title]) => `<option value="${escape(key)}" ${key === value ? 'selected' : ''}>${escape(title)}</option>`).join('')}</select></label>`;
  }
  function openEditor(type,id,group,trigger) {
    if (!Object.hasOwn(labels,type)) return;
    const item = type === 'stay' ? plan.stay : id ? plan[type].find(item => item.id === id) : {};
    if (!item) return;
    editing = {type,id}; returnFocus = trigger || document.activeElement;
    const adding = !id && type !== 'stay';
    $('editor-title').textContent = `${adding ? 'Add' : 'Edit'} ${labels[type]}`;
    let fields = '';
    const f = (name,label,options = {}) => inputField(name,label,item[name] ?? '',options);
    if (type === 'itinerary') fields = selectField('day','Day',item.day || day,[['sat','Saturday · 5 December'],['sun','Sunday · 6 December']]) + inputField('time','Time',item.time || '12:00',{type:'time',required:true}) + f('title','Activity',{required:true,full:true}) + f('description','The little details',{type:'textarea',full:true,max:3000}) + f('query','Place / address',{full:true,max:500,note:'Used for Google Maps directions.'}) + selectField('placeId','Link to a map pin',item.placeId || '',[['','No map pin'],...plan.places.map(place => [place.id,place.name])]) + f('tag','Short tag',{max:40,note:'For example: Priority or Optional.'}) + f('url','Website / information link',{type:'url',full:true,max:2000}) + f('done','Already enjoyed',{type:'checkbox',full:true});
    if (type === 'packing') fields = f('title','What do we need?',{required:true,full:true,max:300}) + selectField('group','List',item.group || group || 'gear',[['prep','Before we go'],['gear','In the bag']]) + f('done','Already checked',{type:'checkbox'});
    if (type === 'restaurants') fields = f('name','Restaurant / food idea',{required:true,full:true}) + f('description','Notes + what to check',{type:'textarea',full:true,max:3000}) + f('query','Place / address',{full:true,max:500}) + f('url','Website / menu link',{type:'url',full:true,max:2000}) + f('confirmed','I’ve confirmed halal ingredients + opening hours',{type:'checkbox',full:true});
    if (type === 'budget') fields = f('name','Expense name',{required:true,full:true}) + inputField('amount','Amount in euros',item.amount ?? 0,{type:'number',required:true,min:0,step:'0.01'}) + inputField('included','Include in total',item.included ?? true,{type:'checkbox'});
    if (type === 'places') fields = f('name','Place name',{required:true,full:true}) + inputField('label','Short pin label',item.label || String(plan.places.length + 1),{required:true,max:6}) + selectField('group','Show with',item.group || 'other',[['sat','Saturday'],['sun','Sunday'],['other','Food + stay']]) + f('query','Place / address',{full:true,max:500,note:'Directions work even without coordinates.'}) + inputField('lat','Latitude',item.lat ?? '',{type:'number',step:'any',note:'Optional · between −90 and 90.'}) + inputField('lng','Longitude',item.lng ?? '',{type:'number',step:'any',note:'Optional · between −180 and 180.'});
    if (type === 'stay') fields = f('name','Accommodation name',{required:true,full:true}) + f('description','Booking, access + sleeping details',{type:'textarea',full:true,max:3000}) + f('query','Place / address',{full:true,max:500}) + f('url','Booking link',{type:'url',full:true,max:2000});
    $('editor-fields').innerHTML = fields;
    $('editor-error').textContent = '';
    lockPage();
    $('editor').showModal();
    $('editor-fields').scrollTop = 0;
    const focus = touchScreen ? $('editor').querySelector('[data-action="close-editor"]') : $('editor-fields').querySelector('[name="title"], [name="name"]') || $('editor-fields').querySelector('input, select');
    focus?.focus({preventScroll:true});
  }
  function closeEditor() {
    const {type,id} = editing || {};
    $('editor').close();
    unlockPage();
    if (returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
    else if (type) restoreFocus(type,id);
  }
  function submitEditor(event) {
    event.preventDefault();
    const {type,id} = editing;
    const values = new FormData(event.currentTarget);
    const value = name => String(values.get(name) || '').trim();
    const checked = name => values.has(name);
    const next = clone(plan);
    let item = type === 'stay' ? {} : {id:id || 'custom-' + crypto.randomUUID()};
    if (type === 'itinerary') item = {...item,day:value('day'),time:value('time'),title:value('title'),description:value('description'),query:value('query'),placeId:value('placeId'),tag:value('tag'),url:value('url'),done:checked('done')};
    if (type === 'packing') item = {...item,title:value('title'),group:value('group'),done:checked('done')};
    if (type === 'restaurants') item = {...item,name:value('name'),description:value('description'),query:value('query'),url:value('url'),confirmed:checked('confirmed')};
    if (type === 'budget') item = {...item,name:value('name'),amount:Number(value('amount')),included:checked('included')};
    if (type === 'places') item = {...item,name:value('name'),label:value('label'),group:value('group'),query:value('query'),lat:value('lat') === '' ? null : Number(value('lat')),lng:value('lng') === '' ? null : Number(value('lng'))};
    if (type === 'stay') next.stay = {name:value('name'),description:value('description'),query:value('query'),url:value('url')};
    else if (id) next[type][next[type].findIndex(item => item.id === id)] = item;
    else if (type === 'itinerary') {
      let lastOfDay = -1;
      next.itinerary.forEach((stop,index) => { if (stop.day === item.day) lastOfDay = index; });
      next.itinerary.splice(lastOfDay < 0 ? next.itinerary.length : lastOfDay + 1,0,item);
    } else next[type].push(item);
    try { plan = validatePlan(next); }
    catch (error) { $('editor-error').textContent = error.message; return; }
    if (type === 'itinerary') day = item.day;
    if (type === 'places') mapFilter = 'all';
    save(); renderAll(); closeEditor(); restoreFocus(type,item.id);
    notify(id || type === 'stay' ? 'Little details updated.' : 'Added to your weekend.');
  }
  function removeItem(type,id) {
    if (!Array.isArray(plan[type])) return;
    const item = plan[type].find(item => item.id === id);
    if (!item) return;
    const previous = clone(plan);
    plan[type] = plan[type].filter(item => item.id !== id);
    if (type === 'places') for (const activity of plan.itinerary) if (activity.placeId === id) activity.placeId = '';
    undoChanges = diffPlans(plan,previous);
    save(true); renderAll(); restoreFocus(type);
    notify(`Removed “${item.title || item.name}”.`,true);
  }
  function moveItem(id,direction) {
    const index = plan.itinerary.findIndex(item => item.id === id), item = plan.itinerary[index];
    if (!item) return;
    const indexes = plan.itinerary.map((stop,i) => stop.day === item.day ? i : -1).filter(i => i >= 0);
    const other = indexes[indexes.indexOf(index) + direction];
    if (other === undefined) { notify(direction < 0 ? 'Already first for this day.' : 'Already last for this day.'); return; }
    [plan.itinerary[index],plan.itinerary[other]] = [plan.itinerary[other],plan.itinerary[index]];
    save(); renderItinerary(); restoreFocus('itinerary',id,direction < 0 ? 'move-up' : 'move-down');
  }
  async function askReplace(description) {
    $('confirm-description').textContent = description;
    $('confirm-dialog').returnValue = '';
    const answer = new Promise(resolve => $('confirm-dialog').addEventListener('close',() => resolve($('confirm-dialog').returnValue === 'confirm'),{once:true}));
    lockPage();
    $('confirm-dialog').showModal();
    return answer;
  }
  function migrateLegacy(legacy) {
    const migrated = clone(defaults);
    if (!legacy || typeof legacy !== 'object') return migrated;
    for (const stop of migrated.itinerary) stop.done = legacy.done?.[stop.id] === true;
    for (const item of migrated.packing) item.done = legacy.pack?.[item.id] === true;
    migrated.restaurants.forEach((item,index) => { item.confirmed = legacy.halal?.[index] === true; });
    for (const item of migrated.budget) {
      const old = legacy.budget?.[item.id];
      if (['castle','museum'].includes(item.id) && typeof old === 'boolean') item.included = old;
      else if (typeof old === 'number' && Number.isFinite(old) && old >= 0 && old <= 1000000) item.amount = old;
    }
    if (typeof legacy.notes === 'string') migrated.notes = legacy.notes.slice(0,30000);
    return validatePlan(migrated);
  }
  async function start() {
    try {
      const [response,settingsResponse] = await Promise.all([fetch(ASSETS + 'plan.json'),fetch(ASSETS + 'settings.json')]);
      if (!response.ok || !settingsResponse.ok) throw new Error('The plan could not be loaded. Please reload the page.');
      defaults = validatePlan(await response.json());
      const settings = await settingsResponse.json();
      if (settings.apiUrl) {
        const endpoint = new URL(settings.apiUrl);
        if (endpoint.protocol !== 'https:' && endpoint.hostname !== '127.0.0.1' && endpoint.hostname !== 'localhost') throw new Error('The shared save service needs a secure URL.');
        apiUrl = endpoint.href;
      }
      await loadSharedPlan();
      syncVisualViewport();
      window.visualViewport?.addEventListener('resize',syncVisualViewport);
      window.visualViewport?.addEventListener('scroll',syncVisualViewport);
      window.addEventListener('resize',syncVisualViewport);
      for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close',unlockPage);
      initializeMap(); renderAll();
      setInterval(refreshSharedPlan,15000);
      window.addEventListener('online',() => dirty ? flushSave() : refreshSharedPlan());
      document.addEventListener('visibilitychange',() => {
        if (document.hidden && dirty) flushSave({keepalive:true});
        else if (!document.hidden) refreshSharedPlan();
      });
      window.addEventListener('pagehide',() => { if (dirty) flushSave({keepalive:true}); });
      document.addEventListener('focusout',() => setTimeout(() => { if (redrawPending) redrawSharedPlan(); },0));
      for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close',() => { if (redrawPending) redrawSharedPlan(); });
      $('notes-input').maxLength = 30000;
      $('notes-input').addEventListener('input',event => { plan.notes = event.target.value; save(); });
      $('editor-form').addEventListener('submit',submitEditor);
      $('editor').addEventListener('cancel',event => { event.preventDefault(); closeEditor(); });
      $('undo-button').addEventListener('click',() => {
        if (!undoChanges) return;
        plan = rebaseChanges(plan,undoChanges); undoChanges = null; save(); renderAll(); notify('That change has been undone.');
      });
      document.addEventListener('click',async event => {
        const button = event.target.closest('button[data-action],button[data-day],button[data-filter]');
        if (!button) return;
        const {action,type,id,group} = button.dataset;
        if (button.dataset.day) { day = button.dataset.day; renderItinerary(); return; }
        if (button.dataset.filter) { mapFilter = button.dataset.filter; renderPlaces(); return; }
        if (action === 'add' || action === 'edit') openEditor(type,action === 'edit' ? id : undefined,group,button);
        if (action === 'remove') removeItem(type,id);
        if (action === 'move-up' || action === 'move-down') moveItem(id,action === 'move-up' ? -1 : 1);
        if (action === 'close-editor') closeEditor();
        if (action === 'hide-done') { hideDone = !hideDone; renderItinerary(); }
        if (action === 'locate') locate(id);
        if (action === 'toggle-map') { mapGestures = !mapGestures; updateMapGestures(); }
        if (action === 'dismiss-toast') $('toast').hidden = true;
        if (action === 'reset' && await askReplace('Restore the original weekend plan? This clears your edits, checkmarks, food confirmations, amounts and notes for everyone using this plan.')) {
          const previous = clone(plan); plan = clone(defaults); undoChanges = diffPlans(plan,previous); save(true); renderAll(); notify('The original little weekend is back.',true);
        }
        if (action === 'print') window.print();
        if (action === 'copy-host') {
          const message = 'Hello! We are planning to stay on 5–6 December with our toddler. Would early check-in around 14:15 be possible? Could you please confirm a travel cot, parking, the exact address and checkout time? Thank you!';
          try { await navigator.clipboard.writeText(message); $('host-status').textContent = 'Copied. Ready to paste into your booking conversation.'; }
          catch { $('host-status').textContent = message; }
        }
      });
      document.addEventListener('change',event => {
        const {check,id} = event.target.dataset;
        if (!check || !Array.isArray(plan[check])) return;
        const item = plan[check].find(item => item.id === id);
        if (!item) return;
        const property = check === 'budget' ? 'included' : check === 'restaurants' ? 'confirmed' : 'done';
        item[property] = event.target.checked;
        save(); updateStats();
        if (check === 'itinerary' && hideDone) { renderItinerary(); $('hide-done').focus({preventScroll:true}); }
        else event.target.closest('.stop,.check-row,.food-row')?.classList.toggle(check === 'restaurants' ? 'confirmed' : 'done',item[property]);
        if (check === 'itinerary') {
          const daily = plan.itinerary.filter(item => item.day === day);
          $('day-count').textContent = `${daily.filter(item => item.done).length}/${daily.length} enjoyed`;
        }
      });
      document.addEventListener('input',event => {
        const id = event.target.dataset.amount;
        if (!id || !event.target.validity.valid || event.target.value === '') return;
        const item = plan.budget.find(item => item.id === id);
        if (item) { item.amount = Number(event.target.value); save(); updateStats(); }
      });
      document.addEventListener('blur',event => {
        const id = event.target.dataset.amount;
        if (id && (!event.target.validity.valid || event.target.value === '')) {
          event.target.value = plan.budget.find(item => item.id === id).amount;
          notify('Use an amount from €0 to €1,000,000, with up to two decimals.');
        }
      },true);
      const sections = [...document.querySelectorAll('main section[id]')];
      // One observer handles all sections, preserving the active section on scroll.
      if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver(entries => {
          const entry = entries.find(entry => entry.isIntersecting);
          if (entry) document.querySelectorAll('.nav-inner a').forEach(anchor => anchor.classList.toggle('active',anchor.hash === '#' + entry.target.id));
        },{rootMargin:'-10% 0px -65% 0px'});
        sections.forEach(section => observer.observe(section));
      }
      window.addEventListener('beforeprint',() => renderItinerary(true));
      window.addEventListener('afterprint',() => renderItinerary());
    } catch (error) {
      $('load-error').textContent = error.message + ' Your saved plan has not been changed.';
      $('load-error').hidden = false;
      $('save-status').textContent = 'Plan unavailable';
      document.querySelectorAll('[data-action]').forEach(button => { button.disabled = true; });
    }
  }
  document.querySelectorAll('img').forEach(image => image.addEventListener('error',() => { image.classList.add('photo-unavailable'); }));
  start();
})();
