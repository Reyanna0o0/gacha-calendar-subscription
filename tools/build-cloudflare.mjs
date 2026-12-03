import fs from 'node:fs';
import { createEngine } from '../vendor/core.mjs';
const games=(await createEngine({}).listGames()).filter(x=>!x.custom).map(x=>({id:x.id,name:x.name,source:x.source || '',eventSource:x.eventSource || '',altSources:x.altSources || [],eventAltSources:x.eventAltSources || []}));
fs.mkdirSync('cloudflare/public/settings',{recursive:true});
fs.writeFileSync('cloudflare/catalog.json',JSON.stringify(games,null,2)+'\n');
for(const name of ['subscription-ui.js','qr.js'])fs.copyFileSync('client/'+name,'cloudflare/public/settings/'+name);
fs.copyFileSync('client/settings.html','cloudflare/public/settings/index.html');
console.log(`Prepared shared settings assets and ${games.length} game entries`);
