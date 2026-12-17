import { generateKeyPairSync, sign } from 'node:crypto';
import { WebSocket } from 'ws';
import { MeterReading, schedule, type Schedule } from '@riwaq/shared';
import { homeAssistant } from './home-assistant';
import { desired } from './schedule';
type State = { id?: string; publicKey?: string; privateKey?: string; relaySchedule?: Schedule };
export function connect(url: string, state: State, save: () => void) {
  const endpoint = new URL(url);
  if (
    endpoint.protocol !== 'wss:' &&
    !(endpoint.protocol === 'ws:' && ['localhost', '127.0.0.1'].includes(endpoint.hostname))
  )
    throw Error('Use a secure WebSocket URL');
  if (!state.privateKey) {
    const pair = generateKeyPairSync('ed25519');
    state.privateKey = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    state.publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    save();
  }
  let last: number | null | undefined,
    busy = false,
    ws: WebSocket,
    authenticated = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const { CLIMATE_ENTITY: entity_id, METER_ENTITY: meter } = process.env;
      if (state.relaySchedule && entity_id) {
        const temperature = desired(state.relaySchedule);
        if (temperature !== last) {
          if (temperature === null) await homeAssistant('services/climate/turn_off', { entity_id });
          else
            await homeAssistant('services/climate/set_temperature', {
              entity_id,
              temperature,
              hvac_mode: 'cool',
            });
          last = temperature;
        }
      }
      if (meter && authenticated && ws.readyState === WebSocket.OPEN) {
        const result = await homeAssistant('states/' + encodeURIComponent(meter));
        if (result.attributes?.unit_of_measurement === 'kWh' && result.state)
          ws.send(
            JSON.stringify(
              MeterReading.parse({ readAt: new Date().toISOString(), kwhTotal: Number(result.state) }),
            ),
          );
      }
    } catch {
      console.warn('Device unavailable, retrying next minute.');
    } finally {
      busy = false;
    }
  }
  function start() {
    ws = new WebSocket(url, { maxPayload: 8192 });
    ws.on('error', () => ws.close());
    ws.on('close', () => {
      authenticated = false;
      setTimeout(start, 10000);
    });
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.challenge) {
          ws.send(
            JSON.stringify({
              publicKey: state.publicKey,
              signature: sign(null, Buffer.from(msg.challenge), state.privateKey!).toString('base64'),
              code: state.id ? undefined : process.env.PAIR_CODE,
            }),
          );
          return;
        }
        if (msg.id) {
          state.id = msg.id;
          authenticated = true;
          console.info('Bridge connected · ' + msg.id);
        }
        if (authenticated && 'schedule' in msg) {
          state.relaySchedule = msg.schedule ? schedule.parse(msg.schedule) : undefined;
          if (!state.relaySchedule) last = undefined;
          save();
          void tick();
        }
      } catch {
        ws.close();
      }
    });
  }
  start();
  setInterval(() => void tick(), 60000);
}
