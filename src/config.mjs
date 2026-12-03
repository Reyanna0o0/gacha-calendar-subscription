import path from 'node:path';

export function readConfig(env=process.env) {
  const production=env.NODE_ENV==='production';
  const port=Number(env.PORT || 8787);
  if(!Number.isInteger(port) || port<1 || port>65535) throw new Error('PORT 需为 1–65535 的整数');
  if(production && (!env.PUBLIC_URL || !env.DATA_FILE)) throw new Error('正式部署必须设置 PUBLIC_URL 和持久存储 DATA_FILE');
  const publicURL=env.PUBLIC_URL || `http://127.0.0.1:${port}`;
  const url=new URL(publicURL);
  if(production && (url.protocol!=='https:' || url.hostname==='localhost' || url.hostname.endsWith('.localhost') || url.hostname==='[::1]' || /^127\./.test(url.hostname))) throw new Error('正式部署 PUBLIC_URL 需要手机可访问的 HTTPS 地址');
  if(production && (!path.isAbsolute(env.DATA_FILE) || !env.CREATE_KEY || env.CREATE_KEY.length<32)) throw new Error('正式部署 DATA_FILE 需为绝对路径，CREATE_KEY 至少 32 字符');
  return {port,host:env.HOST || (production?'0.0.0.0':'127.0.0.1'),filename:path.resolve(env.DATA_FILE || '.data/subscriptions.json'),publicURL,createKey:env.CREATE_KEY,allowedOrigins:(env.ALLOWED_ORIGINS || '').split(',').map(x=>x.trim()).filter(Boolean)};
}
