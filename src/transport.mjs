import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import allowHosts from '../vendor/hosts.json' with { type: 'json' };

export function allowedSourceURL(input) {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !allowHosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host))) throw new Error('来源地址不在允许范围');
  return url;
}
function publicIPv4(ip) {
  if (isIP(ip) !== 4) return false;
  const [a,b] = ip.split('.').map(Number);
  return ![0,10,127,169].includes(a) && !(a===172 && b>=16 && b<=31) && !(a===192 && b===168) && !(a===100 && b>=64 && b<=127) && a<224;
}
export async function fetchSource(input, options = {}, redirects = 0) {
  if(options.signal?.aborted)throw options.signal.reason || new Error('来源请求已取消');
  const url = allowedSourceURL(input);
  const records = await lookup(url.hostname, { all: true, family: 4 });
  const address = records.find(x => publicIPv4(x.address));
  if(options.signal?.aborted)throw options.signal.reason || new Error('来源请求已取消');
  if (!address || records.some(x => !publicIPv4(x.address))) throw new Error('来源域名解析到非公网地址');
  const headers = { 'User-Agent': 'GachaCalendarSubscription/0.0.0', ...options.headers };
  if (options.referer) headers.Referer = options.referer;
  const body = options.body == null ? undefined : String(options.body);
  return await new Promise((resolve,reject) => {
    const request = https.request(url, {
      method: options.method || (body === undefined ? 'GET' : 'POST'), headers,
      lookup: (_hostname,opts,callback) => opts.all ? callback(null, [address]) : callback(null, address.address, 4)
    }, response => {
      if ([301,302,303,307,308].includes(response.statusCode) && response.headers.location) {
        response.resume();
        if (redirects >= 4 || body !== undefined) { reject(new Error('来源重定向不受支持')); return; }
        fetchSource(new URL(response.headers.location, url).href, options, redirects+1).then(resolve,reject); return;
      }
      let length = 0; const chunks = [];
      response.on('data', chunk => { length += chunk.length; if (length > 8*1024*1024) request.destroy(new Error('来源响应超过 8 MB')); else chunks.push(chunk); });
      response.on('error', reject);
      response.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: response.statusCode, headers: { 'content-type': response.headers['content-type'] || 'text/plain' } })));
    });
    const timeout = setTimeout(() => request.destroy(new Error('来源请求超时')), 15000);
    const abort=()=>request.destroy(options.signal.reason || new Error('来源请求已取消'));
    options.signal?.addEventListener('abort',abort,{once:true});
    request.on('close', () => {clearTimeout(timeout);options.signal?.removeEventListener('abort',abort);}); request.on('error', reject);
    if(options.signal?.aborted)abort();
    request.end(body);
  });
}
export const transport = {
  fetchRaw: fetchSource,
  async fetchViaProxy(url, options) { const response = await fetchSource(url,options); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.text(); }
};
