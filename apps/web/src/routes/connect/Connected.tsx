import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../lib/api';
import { useSync } from '../../lib/sync';
import { subscribe } from '../../lib/push';
export function Connected({ homeId }: { homeId: string }) {
  const [message, set] = useState('');
  const [device, select] = useState('');
  const [report, setReport] = useState<string>();
  const [url, download] = useState<string>();
  const local = useQuery({
    queryKey: ['local-services'],
    queryFn: () => api<{ testNotification: boolean }>('/local/services'),
  });
  const studio = useSync((s) => s.studio);
  async function run(action: () => Promise<string>) {
    try {
      set(await action());
    } catch {
      set('Service unavailable. Check the connection and settings.');
    }
  }
  const state = studio?.snapshot('Connected project'),
    room = state?.rooms[state.workspace?.active ?? 0];
  return (
    <details>
      <summary>Connected services</summary>
      <section>
        {local.data?.testNotification && 'Notification' in window && 'serviceWorker' in navigator && (
          <button
            className="btn"
            onClick={() =>
              void run(async () => {
                if ((await Notification.requestPermission()) !== 'granted')
                  return 'Notification permission was declined';
                const registration = await navigator.serviceWorker.getRegistration();
                if (!registration?.active) return 'Reload after the app installs its offline worker';
                await registration.showNotification('Riwaq test notification', {
                  body: 'The browser can display local notifications.',
                });
                return 'Test notification shown';
              })
            }
          >
            Show test notification
          </button>
        )}
        <button
          className="btn"
          onClick={() =>
            run(async () => {
              const result = await api<{ id: string; code: string }>('/devices/pair', 'POST', { homeId });
              select(result.id);
              return 'Bridge pairing code · ' + result.code + ' (5 min)';
            })
          }
        >
          Pair a bridge
        </button>
        <input
          aria-label="Bridge ID"
          placeholder="Bridge ID"
          value={device}
          onChange={(e) => select(e.target.value)}
        />
        {device && room && (
          <>
            {[true, false].map((active) => (
              <button
                className="btn"
                key={String(active)}
                onClick={() =>
                  run(async () => {
                    if (
                      !confirm(
                        active ? 'Apply this room’s cooling schedule on the AC?' : 'Stop scheduling this AC?',
                      )
                    )
                      return '';
                    const { temp, start, end, precool } = room.plan;
                    const result = await api<{ sent: boolean }>(
                      '/devices/' + encodeURIComponent(device) + '/schedule',
                      'PUT',
                      { active, config: { temp, start, end, offset: 4, precool: !!precool } },
                    );
                    return result.sent
                      ? 'Schedule sent to bridge'
                      : 'Bridge offline. Change takes effect after reconnection.';
                  })
                }
              >
                {active ? 'Apply schedule (UAE time)' : 'Stop schedule'}
              </button>
            ))}
          </>
        )}
        <button
          className="btn"
          onClick={() =>
            run(async () => {
              if (!room?.id) throw Error();
              await subscribe(room.id);
              return 'Daily coach enabled';
            })
          }
        >
          Enable 7 am daily coach
        </button>
        <button
          className="btn"
          onClick={() =>
            run(async () => {
              await api('/push/subscribe', 'DELETE');
              return 'Daily coach disabled';
            })
          }
        >
          Disable daily coach
        </button>
        <button
          className="btn"
          onClick={() =>
            run(async () => {
              const { id } = await api<{ id: string }>('/reports', 'POST', { homeId });
              setReport(id);
              download(undefined);
              return 'Report queued';
            })
          }
        >
          Generate PDF report
        </button>
        {report && (
          <button
            className="btn"
            onClick={() =>
              run(async () => {
                const result = await api<{ status: string; url?: string }>('/reports/' + report);
                download(result.url);
                return result.status;
              })
            }
          >
            Check PDF status
          </button>
        )}
        {url && (
          <a href={url} rel="noreferrer" target="_blank">
            Open PDF
          </a>
        )}
        <p role="status">{message}</p>
      </section>
    </details>
  );
}
