import type { ReactNode } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  ArrowUpRight,
  ChevronDown,
  CircleHelp,
  DraftingCompass,
  House,
  Layers,
  Share2,
  Undo2,
} from 'lucide-react';
import { LocationButton } from '../features/location/SitePicker';
import { openShare } from '../features/sharing/ShareDialog';
import { installApp } from '../lib/offline';
import { Account } from '../routes/settings/Account';
import { ProfileMenu } from './ProfileMenu';
import { Icon } from './Icon';
import { DialogHost } from './dialog';
import { help, scrollToImpact, startGuide, toggleLanguage, undo } from './commands';
import { digits, periodLabel, periodView } from './format';
import { city, current, evaluate, project, useProject, useStudio } from './store';
import { Tour, startTour } from '../features/tour/Tour';

/** Mobile impact bar (#mobile-impact). */
function MobileImpact() {
  useProject();
  const tab = useStudio((s) => s.tab);
  const impact = useStudio((s) => s.impact);
  const ready = useStudio((s) => s.version > 0);
  const now = tab === 'design' ? impact?.now : ready ? evaluate(current().plan, city()) : undefined;
  return (
    <div className="mobile-impact" id="mobile-impact">
      {now && (
        <>
          <div>
            <strong>{digits(periodView(now).energy)}</strong> kWh
          </div>
          <div>
            <strong>{digits(periodView(now).energy * project.carbon!)}</strong> kg CO₂
          </div>
          <a
            href="#impact"
            data-action="impact"
            onClick={(e) => {
              e.preventDefault();
              scrollToImpact();
            }}
          >
            {`${periodLabel()} `}
            <Icon icon={ChevronDown} />
          </a>
        </>
      )}
    </div>
  );
}

export function Layout({ children }: { children?: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const tab = useStudio((s) => s.tab);
  const canUndo = useStudio((s) => s.canUndo);
  const toast = useStudio((s) => s.toast);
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
              <Icon icon={House} />
              Home cooling
            </Link>
            <Link to="/design" activeProps={{ className: 'active' }}>
              <Icon icon={DraftingCompass} />
              Design lab
            </Link>
            <Link to="/rooms" activeProps={{ className: 'active' }}>
              <Icon icon={Layers} />
              My rooms
            </Link>
          </nav>
          <div className="utilities">
            <ProfileMenu />
            <button data-action="language" className="language" translate="no" onClick={toggleLanguage}>
              العربية
            </button>
            <LocationButton />
            <button
              className="icon"
              data-action="share"
              aria-label="Share room or open on phone"
              title="Share room or open on phone"
              style={tab === 'design' ? { display: 'none' } : undefined}
              onClick={openShare}
            >
              <Icon icon={Share2} />
            </button>
            <button
              className="icon"
              data-action="help"
              aria-label="How estimates work"
              title="How estimates work"
              onClick={help}
            >
              <Icon icon={CircleHelp} />
            </button>
          </div>
        </div>
      </header>
      <button id="undo" hidden={!canUndo} data-action="undo" onClick={undo}>
        <Icon icon={Undo2} />
        Undo
      </button>
      {children}
      <div className="wrap credits">
        <span>
          Weather data by{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noopener">
            Open-Meteo
          </a>{' '}
          · 2024 hourly archive
        </span>
        <Account />
        <button data-action="guide" onClick={startGuide}>
          Quick tour
        </button>
        <button data-action="demo-tour" onClick={startTour}>
          Demo tour
        </button>
        <button data-action="install" onClick={installApp}>
          Install app
        </button>
        <button data-action="help" onClick={help}>
          Model &amp; assumptions <Icon icon={ArrowUpRight} />
        </button>
      </div>
      <MobileImpact />
      <DialogHost />
      <Tour />
      <div id="toast" role="status">
        {toast}
      </div>
    </>
  );
}
