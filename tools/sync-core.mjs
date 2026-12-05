// Import a reviewed, committed core build and its complete fixture request targets.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {allowedSourceURL} from '../src/transport.mjs';

const checkout=process.argv[2];
if(!checkout)throw Error('Usage: node tools/sync-core.mjs <core-checkout>');
const root=path.resolve(checkout);
execFileSync(process.execPath,['build.mjs','--check'],{cwd:root,stdio:'pipe'});
if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())throw Error('Commit the verified core changes before importing');
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const branch=execFileSync('git',['branch','--show-current'],{cwd:root,encoding:'utf8'}).trim();
const core=fs.readFileSync(path.join(root,'packages/core/core.mjs'));
const {createEngine}=await import(pathToFileURL(path.join(root,'packages/core/core.mjs')).href);
const targets=new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(root,'test/map.json'),'utf8'))).filter(u=>u.startsWith('https://')));
for(const source of createEngine().__test.SOURCES)for(const url of [source.url,source.eventUrl,...(source.altSources||[]).map(x=>x.url),...(source.eventAltSources||[]).map(x=>x.url)])if(url?.startsWith('https://'))targets.add(url);
const missing=new Set();for(const url of targets){try{allowedSourceURL(url);}catch{missing.add(new URL(url).hostname);}}
if(missing.size)throw Error('Review and register request hosts before importing: '+[...missing].sort().join(', '));
const byHost=new Map();for(const url of [...targets].sort()){const parsed=new URL(url);parsed.hash='';if(!byHost.has(parsed.hostname))byHost.set(parsed.hostname,parsed.href);}
fs.writeFileSync('vendor/core.mjs',core);
const provenance=JSON.parse(fs.readFileSync('vendor/provenance.json','utf8'));
fs.writeFileSync('vendor/provenance.json',JSON.stringify({...provenance,branch,commit,sha256:createHash('sha256').update(core).digest('hex')},null,2)+'\n');
fs.writeFileSync('vendor/source-targets.json',JSON.stringify({commit,targets:[...byHost].sort(([a],[b])=>a.localeCompare(b)).map(([host,url])=>({host,url}))},null,2)+'\n');
console.log(JSON.stringify({commit,requestHosts:byHost.size,sourceURLs:targets.size}));
