import test from 'node:test';
import assert from 'node:assert/strict';
import {readConfig} from '../src/config.mjs';
test('production requires an explicit reachable origin, durable file path and strong creation key',()=>{
  assert.equal(readConfig({CREATE_KEY:'test-create-key'}).host,'127.0.0.1');
  const good={NODE_ENV:'production',PUBLIC_URL:'https://calendar.example',DATA_FILE:'/data/subscriptions.json',CREATE_KEY:'c'.repeat(32)};
  assert.equal(readConfig(good).host,'0.0.0.0');
  for(const bad of [{PUBLIC_URL:''},{PUBLIC_URL:'http://127.0.0.1:8787'},{PUBLIC_URL:'https://127.1.2.3'},{DATA_FILE:'temporary.json'},{CREATE_KEY:'too-short'},{PORT:'NaN'}])assert.throws(()=>readConfig({...good,...bad}));
});
