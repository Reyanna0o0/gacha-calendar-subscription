import fs from 'node:fs';
import path from 'node:path';

export function openStore(filename) {
  fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  const state = fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename,'utf8')) : { version: 1, subscriptions: {}, profiles: {} };
  if (state.version !== 1 || !state.subscriptions || !state.profiles) throw new Error('订阅数据库版本或内容无效');
  return { state, save() {
    const temporary = filename + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(state), { mode: 0o600 }); fs.renameSync(temporary,filename);
  }};
}
