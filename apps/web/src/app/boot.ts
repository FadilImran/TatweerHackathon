import { activate, setStudio } from '../lib/sync';
import { api, type User } from '../lib/api';
import { configureCommands, reload, reset, route } from './commands';
import { initLegacy } from './legacy';
import { automaticLocation } from '../features/location/weather';
import { snapshot, type Tab } from './store';

/**
 * Starts the studio once the layout is in the DOM: creates the legacy modules, opens the
 * first page, registers the account sync contract and signs in (or locates a guest).
 */
export function bootStudio(page: Tab, navigate: (tab: Tab) => void) {
  initLegacy();
  configureCommands(navigate);
  route(page);
  setStudio({ snapshot, reload, reset });
  void (async () => {
    const user = await api<User>('/auth/me', 'GET', undefined, AbortSignal.timeout(5000)).catch(
      () => undefined,
    );
    if (user) await activate(user);
    else void automaticLocation();
  })();
}
