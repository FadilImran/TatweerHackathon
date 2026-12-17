import { api } from './api';
export async function subscribe(roomId: string) {
  const { key } = await api<{ key: string }>('/push/key');
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('/push/subscribe', 'POST', {
    subscription: sub.toJSON(),
    roomId,
    coachHour: 7,
    locale: document.documentElement.lang,
  });
}
