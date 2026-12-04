import test from 'node:test';
import assert from 'node:assert/strict';
import {BlobNotFoundError} from '@vercel/blob';
import {createBlobStore} from '../lib/blob-store.mjs';
const download = plan => ({statusCode:200,stream:new Response(JSON.stringify(plan)).body,blob:{etag:'W/"download-tag"'}});
test('uses matching strong metadata ETags rather than a weak download ETag',async()=>{
 let calls=[];const store=createBlobStore({head:async()=>{calls.push('head');return{etag:'"strong"'}},get:async(_path,options)=>{calls.push('get');assert.equal(options.useCache,false);return download({notes:'correct'})}});
 assert.deepEqual(await store.read(),{plan:{notes:'correct'},revision:'"strong"'});assert.deepEqual(calls,['head','get','head']);
});
test('retries a body read if another writer changes the file between metadata reads',async()=>{
 let reads=0,heads=0;const tags=['"old"','"new"','"new"','"new"'];const store=createBlobStore({head:async()=>({etag:tags[heads++]}),get:async()=>download({notes:++reads===1?'old':'new'})});
 assert.deepEqual(await store.read(),{plan:{notes:'new'},revision:'"new"'});assert.equal(reads,2);
});
test('an absent file is available for safe first-time seeding',async()=>{
 const store=createBlobStore({head:async()=>{throw new BlobNotFoundError()}});assert.equal(await store.read(),null);
});
test('writes preserve strong conditional revision and never allow blind overwrites',async()=>{
 const store=createBlobStore({put:async(path,body,options)=>{assert.equal(path,'turku/plan.json');assert.equal(options.ifMatch,'"strong"');assert.equal(options.allowOverwrite,true);assert.equal(options.access,'private');return{etag:'"next"'}}});assert.equal(await store.write({notes:'new'},'"strong"'),'"next"');
});
