import fs from 'node:fs';
import {build} from 'esbuild';
import './build-cloudflare.mjs';

// Generated output only. Credentials and account-specific configuration live
// outside this directory and must never enter the uploaded asset set.
const output='cloudflare/pages-dist';
fs.rmSync(output,{recursive:true,force:true});
fs.mkdirSync(output+'/settings',{recursive:true});
for(const name of ['index.html','subscription-ui.js','qr.js'])fs.copyFileSync('cloudflare/public/settings/'+name,output+'/settings/'+name);
await build({entryPoints:['cloudflare/pages/entry.mjs'],outfile:output+'/_worker.js',bundle:true,format:'esm',platform:'browser',target:'es2022',external:['node:*'],sourcemap:false});
fs.writeFileSync(output+'/_routes.json',JSON.stringify({version:1,include:['/*'],exclude:[]},null,2)+'\n');
console.log('Prepared Pages entry and shared settings assets; existing D1 data stays in place');
