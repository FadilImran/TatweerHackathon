import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import push from 'web-push';
import { makeServer } from './local';
import { connect } from './relay';
const file = path.join(os.homedir(), '.riwaq-bridge.json');
const state = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, 'utf8'))
  : { vapid: push.generateVAPIDKeys() };
const save = () => {
  fs.writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
};
if (process.env.BRIDGE_URL) connect(process.env.BRIDGE_URL, state, save);
else {
  const { server, tick } = makeServer(process.env, state, save);
  save();
  server.listen(Number(process.env.BRIDGE_PORT || 8790), '127.0.0.1', () => {
    console.log('Riwaq bridge listening on loopback');
    tick();
    setInterval(() => tick(), 60000);
  });
}
