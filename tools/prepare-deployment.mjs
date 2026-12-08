import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=process.cwd(),destination=path.join(root,'deployment-package');
const {name,version}=JSON.parse(fs.readFileSync('package.json','utf8'));
const files=['package.json','package-lock.json','.gitignore','LICENSE','CHANGELOG.md','README.md','README.txt','DEPLOY-FREE.txt','THIRD-PARTY.txt','cloudflare/worker.mjs','cloudflare/catalog.json','cloudflare/wrangler.jsonc','cloudflare/pages/entry.mjs','cloudflare/pages/wrangler.jsonc'];
const directories=['docs','src','data','client','vendor','test','tools','.github/workflows','cloudflare/migrations','cloudflare/public'];
for(const directory of directories)for(const entry of fs.readdirSync(directory,{recursive:true,withFileTypes:true}))if(entry.isFile())files.push(path.relative(root,path.join(entry.parentPath,entry.name)));
const unique=[...new Set(files)].sort();
for(const file of unique) {
  if(file.split(path.sep).some(part=>part.startsWith('.') && !['.github','.gitignore'].includes(part)))throw new Error('拒绝打包隐藏文件：'+file);
  if(!fs.lstatSync(path.join(root,file)).isFile())throw new Error('拒绝非普通文件：'+file);
}
// This directory is generated output only; never includes the working database.
fs.rmSync(destination,{recursive:true,force:true});
const manifest=[];
for(const file of unique){const target=path.join(destination,file);fs.mkdirSync(path.dirname(target),{recursive:true});const bytes=fs.readFileSync(file);fs.writeFileSync(target,bytes);manifest.push({file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}
fs.writeFileSync(path.join(destination,'deployment-manifest.json'),JSON.stringify({schemaVersion:1,name,version,createdAt:new Date().toISOString(),files:manifest},null,2)+'\n');
console.log(`Prepared ${name} v${version}: ${manifest.length} files; database, credentials and test evidence excluded`);
