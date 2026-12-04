(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TurkuPlanData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clone = value => JSON.parse(JSON.stringify(value));
  function validatePlan(input) {
    const fail = message => { throw new Error(message); };
    if (!input || typeof input !== 'object' || input.schemaVersion !== 2) fail('This plan file has an unsupported format.');
    const text = (value, name, max = 3000, required = false) => {
      if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(`Invalid ${name}.`);
      return value;
    };
    const bool = (value, name) => typeof value === 'boolean' ? value : fail(`Invalid ${name}.`);
    const choice = (value, values, name) => values.includes(value) ? value : fail(`Invalid ${name}.`);
    const url = value => {
      text(value,'website address',2000);
      if (!value) return '';
      try { const parsed = new URL(value); if (!['https:','http:'].includes(parsed.protocol) || parsed.username || parsed.password) fail('Use a regular http or https website address.'); }
      catch { fail('Use a regular http or https website address.'); }
      return value;
    };
    const items = (value, name, transform) => {
      if (!Array.isArray(value) || value.length > 300) fail(`The ${name} list must contain at most 300 items.`);
      const ids = new Set();
      return value.map(item => {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id) || ids.has(item.id)) fail(`Invalid or duplicate ID in ${name}.`);
        ids.add(item.id);
        return {id:item.id,...transform(item)};
      });
    };
    const trip = input.trip, stay = input.stay;
    if (!trip || !stay) fail('The plan needs trip and accommodation details.');
    const coordinate = (value, max) => value === null ? null : typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max ? value : fail('Invalid map coordinates.');
    const result = {
      schemaVersion:2,
      trip:{title:text(trip.title,'trip title',150,true),subtitle:text(trip.subtitle,'subtitle',300),description:text(trip.description,'trip description'),startDate:text(trip.startDate,'start date',10),endDate:text(trip.endDate,'end date',10),travelers:text(trip.travelers,'travelers',150),departure:text(trip.departure,'departure',150),checkedDate:text(trip.checkedDate,'checked date',10)},
      notes:text(input.notes,'notes',30000),
      stay:{name:text(stay.name,'accommodation name',200,true),description:text(stay.description,'accommodation details'),query:text(stay.query,'accommodation location',500),url:url(stay.url)},
      itinerary:items(input.itinerary,'activities',s => ({day:choice(s.day,['sat','sun'],'activity day'),time:typeof s.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.time) ? s.time : fail('Use a valid activity time.'),title:text(s.title,'activity title',200,true),description:text(s.description,'activity details'),query:text(s.query,'activity location',500),placeId:text(s.placeId,'map place reference',80),tag:text(s.tag,'activity tag',40),url:url(s.url),done:bool(s.done,'activity completion')})),
      packing:items(input.packing,'checklist',s => ({group:choice(s.group,['prep','gear'],'checklist group'),title:text(s.title,'checklist title',300,true),done:bool(s.done,'checklist completion')})),
      restaurants:items(input.restaurants,'food options',s => ({name:text(s.name,'food option name',200,true),description:text(s.description,'food details'),query:text(s.query,'food location',500),url:url(s.url),confirmed:bool(s.confirmed,'food confirmation')})),
      budget:items(input.budget,'expenses',s => ({name:text(s.name,'expense name',200,true),amount:typeof s.amount === 'number' && Number.isFinite(s.amount) && s.amount >= 0 && s.amount <= 1000000 ? s.amount : fail('Expense amounts must be between 0 and 1,000,000.'),included:bool(s.included,'expense inclusion')})),
      places:items(input.places,'map places',s => {
        const lat = coordinate(s.lat,90), lng = coordinate(s.lng,180);
        if ((lat === null) !== (lng === null)) fail('Enter both latitude and longitude, or leave both empty.');
        return {name:text(s.name,'map place name',200,true),label:text(s.label,'map marker label',6,true),group:choice(s.group,['sat','sun','other'],'map category'),query:text(s.query,'map location',500),lat,lng};
      })
    };
    if (result.trip.startDate !== '2026-12-05' || result.trip.endDate !== '2026-12-06') fail('This weekend plan is for 5–6 December 2026.');
    for (const activity of result.itinerary) if (!result.places.some(p => p.id === activity.placeId)) activity.placeId = '';
    return result;
  }

  const listNames = ['itinerary','packing','restaurants','budget','places'];
  const fields = {
    itinerary:['day','time','title','description','query','placeId','tag','url','done'],
    packing:['group','title','done'],
    restaurants:['name','description','query','url','confirmed'],
    budget:['name','amount','included'],
    places:['label','name','group','lat','lng','query'],
    stay:['name','description','query','url'],
    trip:['title','subtitle','description','startDate','endDate','travelers','departure','checkedDate']
  };
  const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  function diffPlans(before, after) {
    const changes = [];
    for (const collection of listNames) {
      const previous = new Map(before[collection].map(item => [item.id,item]));
      const current = new Map(after[collection].map(item => [item.id,item]));
      for (const item of before[collection]) if (!current.has(item.id)) changes.push({collection,id:item.id,action:'remove'});
      for (const item of after[collection]) {
        const old = previous.get(item.id);
        const value = {};
        for (const field of fields[collection]) if (!old || !equal(old[field],item[field])) value[field] = clone(item[field]);
        if (Object.keys(value).length) changes.push({collection,id:item.id,action:'upsert',create:!old,value});
      }
      if (!equal(before[collection].map(item => item.id),after[collection].map(item => item.id))) changes.push({collection,action:'order',value:after[collection].map(item => item.id)});
    }
    for (const collection of ['stay','trip']) {
      const value = {};
      for (const field of fields[collection]) if (!equal(before[collection][field],after[collection][field])) value[field] = clone(after[collection][field]);
      if (Object.keys(value).length) changes.push({collection,action:'set',value});
    }
    if (before.notes !== after.notes) changes.push({collection:'notes',action:'set',value:after.notes});
    return changes;
  }
  function applyChanges(input, changes) {
    if (!Array.isArray(changes) || changes.length > 2000) throw new Error('Invalid change list.');
    const plan = clone(input);
    for (const change of changes) {
      if (!change || typeof change !== 'object') throw new Error('Invalid change.');
      const {collection,action,id,value} = change;
      if (listNames.includes(collection)) {
        if (action === 'order') {
          if (!Array.isArray(value) || value.length > 300 || value.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) || new Set(value).size !== value.length) throw new Error('Invalid item order.');
          const items = new Map(plan[collection].map(item => [item.id,item]));
          plan[collection] = [...value.filter(id => items.has(id)).map(id => items.get(id)),...plan[collection].filter(item => !value.includes(item.id))];
          continue;
        }
        if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new Error('Invalid item ID.');
        const index = plan[collection].findIndex(item => item.id === id);
        if (action === 'remove') {
          if (index >= 0) plan[collection].splice(index,1);
          continue;
        }
        if (action !== 'upsert' || !value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !fields[collection].includes(key))) throw new Error('Invalid item update.');
        if (index < 0 && change.create !== true) {
          const error = new Error('This item was removed on another device.'); error.status = 409; throw error;
        }
        if (index < 0) plan[collection].push({id,...value});
        else plan[collection][index] = {...plan[collection][index],...value,id};
      } else if (collection === 'notes' && action === 'set') plan.notes = value;
      else if (['stay','trip'].includes(collection) && action === 'set' && value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => fields[collection].includes(key))) plan[collection] = {...plan[collection],...value};
      else throw new Error('Invalid plan update.');
    }
    return validatePlan(plan);
  }
  return {validatePlan,diffPlans,applyChanges};
});
