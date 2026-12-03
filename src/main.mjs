import { createService } from './service.mjs';
import { readConfig } from './config.mjs';
const config=readConfig();
const app=await createService(config);
app.server.listen(config.port,config.host,()=>console.log(`订阅服务已启动：${config.publicURL}\n订阅设置：/settings/`));
let closing=false;
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{if(closing)return;closing=true;void app.close().then(()=>process.exit(0));});
