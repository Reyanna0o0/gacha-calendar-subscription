import service from '../worker.mjs';

// Pages has deployment-specific preview hosts. Only the configured stable host
// serves subscription credentials; source ingestion stays on the existing Worker.
export default {async fetch(request,env,context) {
  const url=new URL(request.url),canonical=new URL(env.PUBLIC_URL);
  const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
  if(url.host!==canonical.host || url.pathname.startsWith('/internal/'))return new Response('Not found',{status:404,headers});
  if(url.protocol!==canonical.protocol)return new Response(null,{status:308,headers:{...headers,Location:canonical.origin+url.pathname+url.search}});
  return service.fetch(request,env,context);
}};
