import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createPlanService, MAX_BODY_BYTES} from '../lib/service.mjs';
import {blobStore} from '../lib/blob-store.mjs';

const require = createRequire(import.meta.url);
const {validatePlan, applyChanges} = require('../lib/plan-data.cjs');
const seed = JSON.parse(readFileSync(new URL('../seed-plan.json',import.meta.url),'utf8'));
const clone = value => JSON.parse(JSON.stringify(value));
const ORIGIN = 'https://oussamabatouche.com';
class Conflict extends Error {}

function mockStore(initial = seed) {
  return {
    plan: initial ? clone(initial) : null, version: initial ? 1 : 0,
    reads:0, writes:0, creates:0,
    async read() { this.reads++; return this.plan ? {plan:clone(this.plan),revision:`"r${this.version}"`} : null; },
    async create(plan) { this.creates++; if (this.plan) throw new Error('Already exists'); this.plan = clone(plan); this.version++; return `"r${this.version}"`; },
    async write(plan,revision) {
      this.writes++;
      if (revision !== `"r${this.version}"`) throw new Conflict();
      this.plan = clone(plan); this.version++; return `"r${this.version}"`;
    },
    isConflict:error => error instanceof Conflict,
  };
}
function service(store = mockStore()) { return createPlanService({store,seedPlan:seed,validatePlan,applyChanges}); }
function patch(changes, extra = {}) {
  return new Request('https://save.example/api/plan',{method:'PATCH',headers:{Origin:ORIGIN,'Content-Type':'application/json',...extra.headers},body:JSON.stringify({baseRevision:'"r1"',changes,...extra.body})});
}
const completion = value => [{collection:'packing',action:'upsert',id:'p0',value:{done:value},create:false}];

test('loads the persistent plan with no-store, noindex, revision and exact-origin CORS',async () => {
  const store = mockStore(); const response = await service(store)(new Request('https://save.example/api/plan',{headers:{Origin:ORIGIN}}));
  assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('X-Robots-Tag'),'noindex, nofollow');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),ORIGIN);assert.equal(response.headers.get('ETag'),'"r1"');assert.deepEqual((await response.json()).plan,validatePlan(seed));assert.equal(store.creates,0);
});
test('creates the initial file once, without overwriting on later reads',async () => {
  const store = mockStore(null),handle = service(store);
  assert.equal((await handle(new Request('https://save.example/api/plan'))).status,200);
  store.plan.notes = 'Already edited';
  assert.equal((await (await handle(new Request('https://save.example/api/plan'))).json()).plan.notes,'Already edited');assert.equal(store.creates,1);
});
test('a simultaneous first reader recovers the file another reader created',async () => {
  const store = mockStore(null);
  store.create = async function () { this.creates++;this.plan = clone(seed);this.plan.notes = 'A winner';this.version = 1;throw new Error('Already exists'); };
  const response = await service(store)(new Request('https://save.example/api/plan'));assert.equal(response.status,200);assert.equal((await response.json()).plan.notes,'A winner');assert.equal(store.creates,1);
});
test('preflight permits only exact configured origins and expected headers',async () => {
  const store = mockStore(),handle = service(store);
  const response = await handle(new Request('https://save.example/api/plan',{method:'OPTIONS',headers:{Origin:ORIGIN}}));
  assert.equal(response.status,204);assert.equal(response.headers.get('Access-Control-Allow-Methods'),'GET, PATCH, OPTIONS');assert.equal(response.headers.get('Access-Control-Allow-Headers'),'Content-Type');assert.equal(response.headers.get('Access-Control-Allow-Credentials'),null);assert.equal(store.reads,0);
  const denied = await handle(new Request('https://save.example/api/plan',{method:'OPTIONS',headers:{Origin:'https://oussamabatouche.com.evil.example'}}));assert.equal(denied.status,403);assert.equal(denied.headers.get('Access-Control-Allow-Origin'),null);
});
test('writes require a matching Origin and cannot redirect to arbitrary blobs',async () => {
  const store = mockStore(),handle = service(store);
  const missing = new Request('https://save.example/api/plan',{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal((await handle(missing)).status,403);
  assert.equal((await handle(patch(completion(true),{headers:{Origin:'https://attacker.example'}}))).status,403);
  assert.equal(store.reads,0);assert.equal(store.writes,0);
  const safe = await handle(patch(completion(true),{body:{pathname:'elsewhere.json'}}));assert.equal(safe.status,200);assert.equal(store.plan.packing[0].done,true);
});
test('updates only changed fields while retaining other fields and unrelated edits',async () => {
  const store = mockStore();store.plan.packing[0].title = 'Title changed elsewhere';store.plan.notes = 'Someone else’s note';store.version = 2;
  const response = await service(store)(patch(completion(true)));
  assert.equal(response.status,200);const body = await response.json();assert.equal(body.rebased,true);assert.equal(body.plan.packing[0].done,true);assert.equal(body.plan.packing[0].title,'Title changed elsewhere');assert.equal(body.plan.notes,'Someone else’s note');assert.equal(body.revision,'"r3"');
});
test('conditional-write races retry against latest storage without losing concurrent edits',async () => {
  const store = mockStore(),original = store.write;
  store.write = async function (plan,revision) {
    if (!this.once) { this.once = true;this.plan.packing[0].title = 'Concurrent title';this.version++;throw new Conflict(); }
    return original.call(this,plan,revision);
  };
  const response = await service(store)(patch(completion(true)));assert.equal(response.status,200);assert.equal(store.plan.packing[0].done,true);assert.equal(store.plan.packing[0].title,'Concurrent title');assert.equal(store.version,3);
});
test('conflicts stop after three attempts and return a retryable status',async () => {
  const store = mockStore();let attempts = 0;
  store.write = async () => { attempts++;throw new Conflict(); };
  const response = await service(store)(patch(completion(true)));assert.equal(response.status,409);assert.equal(attempts,3);assert.equal((await response.json()).code,'conflict');assert.equal(store.plan.packing[0].done,false);
});
test('an edit to an item deleted on another device returns 409 and does not resurrect it',async () => {
  const store = mockStore();store.plan.packing = store.plan.packing.filter(item => item.id !== 'p0');
  const response = await service(store)(patch(completion(true)));assert.equal(response.status,409);assert.equal(store.writes,0);assert(!store.plan.packing.some(item => item.id === 'p0'));
});
test('reordering retains new items added on another device',async () => {
  const store = mockStore();store.plan.packing.push({id:'new-remote',group:'gear',title:'Remote teddy',done:false});
  const response = await service(store)(patch([{collection:'packing',action:'order',value:seed.packing.map(item => item.id).reverse()}]));assert.equal(response.status,200);assert.equal(store.plan.packing.at(-1).id,'new-remote');
});
test('invalid changes, URLs, prototype fields and malformed JSON leave storage unchanged',async () => {
  const store = mockStore(),handle = service(store);
  for (const changes of [
    [{collection:'itinerary',action:'upsert',id:'s1',value:{url:'javascript:alert(1)'},create:false}],
    [{collection:'budget',action:'upsert',id:'stay',value:{amount:-1},create:false}],
    JSON.parse('[{"collection":"stay","action":"set","value":{"__proto__":{"polluted":true}}}]'),
    [{collection:'__proto__',action:'set',value:{polluted:true}}],
  ]) assert.equal((await handle(patch(changes))).status,400);
  const malformed = new Request('https://save.example/api/plan',{method:'PATCH',headers:{Origin:ORIGIN,'Content-Type':'application/json'},body:'{bad'});assert.equal((await handle(malformed)).status,400);
  assert.equal(store.writes,0);assert.equal({}.polluted,undefined);assert.deepEqual(store.plan,seed);
});
test('body and operation limits are enforced before writing',async () => {
  const store = mockStore(),handle = service(store);
  assert.equal((await handle(patch(Array(2001).fill({})))).status,400);
  const oversized = new Request('https://save.example/api/plan',{method:'PATCH',headers:{Origin:ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({text:'é'.repeat(MAX_BODY_BYTES/2)})});assert.equal((await handle(oversized)).status,413);
  const nonJson = new Request('https://save.example/api/plan',{method:'PATCH',headers:{Origin:ORIGIN,'Content-Type':'text/plain'},body:'{}'});assert.equal((await handle(nonJson)).status,415);assert.equal(store.writes,0);
});
test('no-op retries are idempotent and do not create an extra blob version',async () => {
  const store = mockStore(),handle = service(store);
  await handle(patch(completion(true)));const version = store.version;
  const response = await handle(patch(completion(true)));assert.equal(response.status,200);assert.equal(store.version,version);assert.equal(store.writes,1);
});
test('unexpected storage failures do not expose credentials or internals',async () => {
  const store = mockStore();store.read = async () => { throw new Error('secret_token=do-not-expose'); };
  const response = await service(store)(new Request('https://save.example/api/plan'));assert.equal(response.status,503);assert(!(await response.text()).includes('do-not-expose'));
});
test('unsupported methods have no storage side effects',async () => {
  const store = mockStore();const response = await service(store)(new Request('https://save.example/api/plan',{method:'DELETE',headers:{Origin:ORIGIN}}));assert.equal(response.status,405);assert.equal(store.reads,0);assert.equal(store.writes,0);
});
test('the production adapter uses fixed private storage with current SDK exports',() => {
  assert.equal(typeof blobStore.read,'function');assert.equal(typeof blobStore.create,'function');assert.equal(typeof blobStore.write,'function');assert.equal(typeof blobStore.isConflict,'function');
});
