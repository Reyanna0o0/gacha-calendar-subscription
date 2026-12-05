import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { fetchSource } from './transport.mjs';
import { validateImageText } from './image-consensus.mjs';

const execute = promisify(execFile);
const dataDirectory = new URL('../data/', import.meta.url);
const readerScript=fileURLToPath(new URL('../tools/read-image.py',import.meta.url));
const cacheVersion=4;

export function createImageTextReader({fetchImage=fetchSource,cacheDirectory='.data/image-text',runOCR,runRefinement,reviewed=[]}={}) {
  const memory = new Map();
  async function ocr(bytes,signal) {
    if(runOCR)return runOCR(bytes,signal);
    const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'gacha-ocr-'));
    try {
      const input=path.join(temporary,'announcement');await fs.writeFile(input,bytes);
      const options={signal,timeout:120000,maxBuffer:2*1024*1024};
      const results=await Promise.allSettled([
        execute(process.env.OCR_PYTHON || 'python3',[readerScript,input],options),
        execute(process.env.OCR_VISION_BINARY || path.resolve('.data/read-image-vision'),[input],options)
      ]);
      for(const result of results)if(result.status==='rejected')throw result.reason;
      const primary=JSON.parse(results[0].value.stdout),secondary=JSON.parse(results[1].value.stdout);
      return {...primary,passes:[primary.passes[0],secondary]};
    } finally {await fs.rm(temporary,{recursive:true,force:true});}
  }
  async function refine(bytes,observation,signal) {
    if(runRefinement)return runRefinement(bytes,observation,signal);
    if(runOCR)return null; // An injected OCR provider owns its observations.
    const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'gacha-ocr-heading-'));
    try {
      const input=path.join(temporary,'announcement'),record=path.join(temporary,'observations.json');
      await fs.writeFile(input,bytes);await fs.writeFile(record,JSON.stringify(observation));
      const result=await execute(process.env.OCR_PYTHON || 'python3',[readerScript,input,record],{signal,timeout:60000,maxBuffer:1024*1024});
      return JSON.parse(result.stdout).refinements;
    } finally {await fs.rm(temporary,{recursive:true,force:true});}
  }
  return async function readImageText(input,{signal,referer,publishTime,title,gameId,titleHints}={}) {
    const url=new URL(input);
    let officialNikki=false;
    try {const origin=new URL(referer);officialNikki=url.hostname==='webstatic.papegames.com' && origin.protocol==='https:' && origin.hostname==='infinitynikki.nuanpaper.com' && /^\/news\/\d+$/.test(origin.pathname);}catch {}
    if(url.protocol!=='https:' || url.username || url.password || url.port || !(url.hostname.endsWith('.tapimg.com') || officialNikki))throw new Error('图片来源不在允许范围');
    if(signal?.aborted)throw signal.reason || new Error('Aborted');
    const memoryKey=JSON.stringify([url.href,publishTime,title,gameId,titleHints]);
    if(memory.has(memoryKey))return memory.get(memoryKey);
    const pending=(async()=>{
      const response=await fetchImage(url.href,{signal,referer});
      if(!response.ok || !/^image\//i.test(response.headers.get('content-type') || ''))throw new Error('公告图片下载失败');
      const bytes=Buffer.from(await response.arrayBuffer());
      if(bytes.length>8*1024*1024)throw new Error('公告图片超过 8 MB');
      const hash=createHash('sha256').update(bytes).digest('hex');
      const entry=reviewed.find(x=>x.url===url.href && x.sha256===hash);
      if(entry) return {verified:true,text:entry.text ?? await fs.readFile(new URL(entry.textFile,dataDirectory),'utf8')};
      await fs.mkdir(cacheDirectory,{recursive:true});
      const file=path.join(cacheDirectory,hash+'.json');
      let cached;
      try {cached=JSON.parse(await fs.readFile(file,'utf8'));} catch {}
      if([2,3].includes(cached?.cacheVersion) && cached.observation && !cached.error)cached.cacheVersion=cacheVersion;
      if(cached?.cacheVersion!==cacheVersion)cached=null;
      if(cached?.error && Date.now()-Date.parse(cached.checkedAt)>86400000)cached=null;
      if(!cached) {
        let observation=null,error='';
        try {observation=await ocr(bytes,signal);} catch(e) {if(signal?.aborted)throw e;error='图片文字识别失败';}
        cached={cacheVersion,url:url.href,source:referer || '',sha256:hash,observation,checkedAt:new Date().toISOString(),...(error?{error}:{})};
        // Cache the two observations by content hash; publication still requires
        // per-section agreement and strict dates for this announcement context.
        await fs.writeFile(file,JSON.stringify(cached,null,2)+'\n');
      }
      // Successful old observations remain useful. Add bounded recognition of
      // original heading crops once, without repeating either full-image OCR.
      if(cached.observation?.passes?.[0]?.engine==='rapidocr' && !Array.isArray(cached.observation.passes[0].refinements)
        && (!cached.refinementFailedAt || Date.now()-Date.parse(cached.refinementFailedAt)>86400000)) {
        try {
          const refinements=await refine(bytes,cached.observation,signal);
          if(Array.isArray(refinements))cached.observation.passes[0].refinements=refinements;
        }catch(e){if(signal?.aborted)throw e;cached.refinementFailedAt=new Date().toISOString();}
        await fs.writeFile(file,JSON.stringify(cached,null,2)+'\n');
      }
      return validateImageText(cached.observation,{publishTime,title,gameId,titleHints});
    })();
    memory.set(memoryKey,pending);
    try{return await pending;}finally{memory.delete(memoryKey);}
  };
}
