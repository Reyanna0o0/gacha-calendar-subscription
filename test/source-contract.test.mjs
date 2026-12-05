import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import targets from '../vendor/source-targets.json' with {type:'json'};
import provenance from '../vendor/provenance.json' with {type:'json'};
import {allowedSourceURL} from '../src/transport.mjs';

test('core defaults, alternates and captured detail requests are allowed by the host',()=>{
  assert.equal(targets.commit,provenance.commit);
  assert.equal(createHash('sha256').update(readFileSync(new URL('../vendor/core.mjs',import.meta.url))).digest('hex'),provenance.sha256);
  assert(targets.targets.length>0);
  for(const target of targets.targets){assert.equal(allowedSourceURL(target.url).hostname,target.host);}
  for(const host of ['l1-all-plat-server.manjuu.com','l1-prod-plat-server-rgn1.jimi-global.com']){
    assert(targets.targets.some(x=>x.host===host));
    assert.throws(()=>allowedSourceURL('https://'+host+'.example.com/notice'));
  }
});
