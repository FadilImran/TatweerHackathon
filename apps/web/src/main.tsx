// First, so it runs before any module parses with zod.
import './zod-config';
import { createRoot } from 'react-dom/client';
import {
  RouterProvider,
  createRouter,
  createRootRoute,
  createRoute,
  Navigate,
  Outlet,
  useRouterState,
} from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { i18n } from '@riwaq/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Layout } from './app/Layout';
import { Welcome } from './routes/settings/Welcome';
import { bootStudio } from './app/boot';
import { route } from './app/commands';
import { useStudio, type Tab } from './app/store';
import { StudioPage } from './routes/studio/StudioPage';
import { RoomsPage } from './routes/rooms/RoomsPage';
import { DesignPage } from './routes/design/DesignPage';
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
let booted = false;
function Shell() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [ready, setReady] = useState(false);
  const tab = useStudio((s) => s.tab);
  useEffect(() => {
    const page: Tab = path.endsWith('/design') ? 'design' : path.endsWith('/rooms') ? 'rooms' : 'studio';
    if (booted) route(page);
    else {
      booted = true;
      bootStudio(page, (next) => void router.navigate({ to: `/${next}` }));
      setReady(true);
    }
  }, [path]);
  useEffect(() => {
    if (!ready) return;
    document.body.classList.toggle('room-list', tab === 'rooms');
  }, [ready, tab]);
  const Page = tab === 'design' ? DesignPage : tab === 'rooms' ? RoomsPage : StudioPage;
  return (
    <Layout>
      {ready && <Page key={tab} />}
      <Outlet />
    </Layout>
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
const router = createRouter({
  routeTree: root.addChildren(pages),
  basepath: base,
  // Unknown paths (an old bookmark, /index.html from an installed app) open the studio.
  defaultNotFoundComponent: () => <Navigate to="/studio" replace />,
});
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
