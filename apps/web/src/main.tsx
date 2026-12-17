import { createRoot } from 'react-dom/client';
import {
  RouterProvider,
  createRouter,
  createRootRoute,
  createRoute,
  Outlet,
  useRouterState,
} from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { i18n } from '@riwaq/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Layout } from './app/Layout';
import { Welcome } from './routes/settings/Welcome';
import { startStudio } from './app/studio';
import { activate, setStudio } from './lib/sync';
import { api, type User } from './lib/api';
import 'leaflet/dist/leaflet.css';
import './styles/tokens.css';
import './styles/style.css';
import './styles/studio.css';
import './styles/oasis.css';
import './styles/tour.css';
import './styles/tools.css';

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
const base = import.meta.env.BASE_URL;
if (['#studio', '#design', '#rooms'].includes(location.hash))
  history.replaceState(null, '', base + location.hash.slice(1));
type Page = 'studio' | 'rooms' | 'design';
let boot: ReturnType<typeof startStudio> | undefined;
function Shell() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    const page = path.endsWith('/design') ? 'design' : path.endsWith('/rooms') ? 'rooms' : 'studio';
    if (!boot) {
      boot = startStudio(page, (next: Page) => router.navigate({ to: `/${next}` }));
      void boot.then(async (studio) => {
        setStudio(studio);
        const user = await api<User>('/auth/me', 'GET', undefined, AbortSignal.timeout(5000)).catch(
          () => undefined,
        );
        if (user) await activate(user);
        else studio.locate();
      });
    } else void boot.then((s) => s.route(page));
  }, [path]);
  return (
    <>
      <Layout />
      <Outlet />
    </>
  );
}
function Entry() {
  const [entered, setEntered] = useState(false);
  const enter = useCallback(() => setEntered(true), []);

  return entered ? <Shell /> : <Welcome onEnter={enter} />;
}

const root = createRootRoute({ component: Entry });
const pages = (['/', '/studio', '/rooms', '/design'] as const).map((path) =>
  createRoute({ getParentRoute: () => root, path, component: () => null }),
);
const router = createRouter({ routeTree: root.addChildren(pages), basepath: base });
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
createRoot(document.getElementById('root')!).render(
  <I18nextProvider i18n={i18n}>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </I18nextProvider>,
);
