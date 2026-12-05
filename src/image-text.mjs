import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import manifest from '../data/image-transcriptions.json' with { type: 'json' };
import { fetchSource } from './transport.mjs';

const execute = promisify(execFile);
const dataDirectory = new URL('../data/', import.meta.url);

export function createImageTextReader({fetchImage=fetchSource,cacheDirectory='.data/image-text',runOCR,reviewed=manifest}={}) {
  const memory = new Map();
  async function ocr(bytes,signal) {
    if(runOCR)return runOCR(bytes,signal);
    const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'gacha-ocr-'));
    try {
      const input=path.join(temporary,'announcement');await fs.writeFile(input,bytes);
      const args=[input,'stdout','-l','chi_sim','--psm','6'];
      if(process.env.TESSDATA_PREFIX)args.push('--tessdata-dir',process.env.TESSDATA_PREFIX);
      return (await execute('tesseract',args,{signal,timeout:45000,maxBuffer:1024*1024})).stdout;
    } finally {await fs.rm(temporary,{recursive:true,force:true});}
  }
  return async function readImageText(input,{signal,referer}={}) {
    const url=new URL(input);
    if(url.protocol!=='https:' || url.username || url.password || url.port || !url.hostname.endsWith('.tapimg.com'))throw new Error('图片来源不在允许范围');
    if(signal?.aborted)throw signal.reason || new Error('Aborted');
    if(memory.has(url.href))return memory.get(url.href);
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
      if(cached?.error && Date.now()-Date.parse(cached.checkedAt)>86400000)cached=null;
      if(!cached) {
        let text='',error='';
        try {text=String(await ocr(bytes,signal));} catch(e) {if(signal?.aborted)throw e;error='图片文字识别失败';}
        cached={url:url.href,source:referer || '',sha256:hash,text,verified:false,checkedAt:new Date().toISOString(),...(error?{error}:{})};
        // 原始 OCR 只进待核对工件；识别错的年份、冒号、标题不能成为订阅数据。
        await fs.writeFile(file,JSON.stringify(cached,null,2)+'\n');
      }
      return {verified:false,text:cached.text || ''};
    })();
    memory.set(url.href,pending);
    try{return await pending;}catch(e){memory.delete(url.href);throw e;}
  };
}
