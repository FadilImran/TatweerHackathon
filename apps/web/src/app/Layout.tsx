import { Link, useRouterState } from '@tanstack/react-router';
import { Account } from '../routes/settings/Account';
import { ProfileMenu } from './ProfileMenu';
export function Layout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <>
      <header>
        <div className="wrap top">
          <a href="./" className="brand">
            <img src="icons/riwaq.svg" width="39" height="39" alt="" />
            <span>
              Riwaq <em lang="ar">رواق</em>
              <small>COOL BY DESIGN</small>
            </span>
          </a>
          <nav>
            <Link
              className={path === import.meta.env.BASE_URL ? 'active' : undefined}
              to="/studio"
              activeProps={{ className: 'active' }}
            >
              <i data-lucide="house"></i>Home cooling
            </Link>
            <Link to="/design" activeProps={{ className: 'active' }}>
              <i data-lucide="drafting-compass"></i>Design lab
            </Link>
            <Link to="/rooms" activeProps={{ className: 'active' }}>
              <i data-lucide="layers"></i>My rooms
            </Link>
          </nav>
          <div className="utilities">
            <ProfileMenu />
            <button data-action="language" className="language" translate="no">
              العربية
            </button>
            <button data-action="location" className="location">
              <i data-lucide="map-pin"></i>
              <span id="city">Liwa, UAE</span>
              <i data-lucide="chevron-down"></i>
            </button>
            <button
              className="icon"
              data-action="share"
              aria-label="Share room or open on phone"
              title="Share room or open on phone"
            >
              <i data-lucide="share-2"></i>
            </button>
            <button
              className="icon"
              data-action="help"
              aria-label="How estimates work"
              title="How estimates work"
            >
              <i data-lucide="circle-help"></i>
            </button>
          </div>
        </div>
      </header>
      <button id="undo" hidden data-action="undo">
        <i data-lucide="undo-2"></i>Undo
      </button>
      <main className="wrap" id="main"></main>
      <div className="wrap credits">
        <span>
          Weather data by{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noopener">
            Open-Meteo
          </a>{' '}
          · 2024 hourly archive
        </span>
        <Account />
        <button data-action="guide">Quick tour</button>
        <button data-action="install">Install app</button>
        <button data-action="help">
          Model &amp; assumptions <i data-lucide="arrow-up-right"></i>
        </button>
      </div>
      <div className="mobile-impact" id="mobile-impact"></div>
      <dialog id="modal" aria-labelledby="dialog-title"></dialog>
      <div id="toast" role="status"></div>
    </>
  );
}
