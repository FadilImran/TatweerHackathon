import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, ExternalLink, X } from 'lucide-react';
import { create } from 'zustand';
import { Icon } from '../../app/Icon';
import { guestOnly } from '../../lib/api';
import { useSync } from '../../lib/sync';
import './tour.css';

type Page = 'studio' | 'rooms' | 'design';
type Step = { page?: Page; target?: string; title: string; body: string; tip?: string };

// The guest demo's build sets VITE_FULL_SYSTEM_URL to the hosted full system; other builds link to the code.
const fullSystem: string =
  import.meta.env.VITE_FULL_SYSTEM_URL || 'https://github.com/FadilImran/TatweerHackathon/tree/riwaq-system';
/** The guided demo: an introduction, one stop per major feature, and a closing card. */
export const steps: Step[] = [
  {
    page: 'studio',
    title: 'Welcome to Riwaq',
    body: 'Riwaq helps UAE households, designers and installers plan cooler, cheaper homes. It simulates every hour of a real year of local weather for a room and shows what each upgrade would save. This two-minute tour shows what it can do. Everything runs in your browser.',
  },
  {
    page: 'studio',
    target: '#visual',
    title: 'Your room, in 3D',
    body: 'This is the example living room in Liwa. A scanned room appears here as a 3D twin, with the suggested AC position and airflow. Switch between the 3D view, illustration and floor plan above it.',
    tip: 'Drag the room to turn it.',
  },
  {
    page: 'studio',
    target: '.room-actions',
    title: 'Scan your own room',
    body: 'Film a slow turn or upload a photo. On-device AI estimates the room size, the windows and any AC it can see, and nothing is uploaded. On a desktop, scan the QR code to record with your phone.',
    tip: 'Try “Scan my room” with any photo of a room.',
  },
  {
    page: 'studio',
    target: '#cooling-controls',
    title: 'Change one thing at a time',
    body: 'Set the target temperature and switch on exterior shading, low-E glass, insulation or an inverter AC. The full-year simulation reruns instantly.',
    tip: 'Press + to raise the target by half a degree.',
  },
  {
    page: 'studio',
    target: '#impact',
    title: 'See the impact',
    body: 'Electricity, running cost in AED, CO₂ and AC condensate, compared with where you started. Switch between daily, monthly and yearly figures.',
  },
  {
    page: 'studio',
    target: '.rec-button',
    title: 'Get a ranked plan',
    body: 'Recommendations rank every upgrade by the electricity it saves, then explain daily operation and how much condensate the AC could recover.',
    tip: 'Open it and press Apply on the top suggestion.',
  },
  {
    page: 'studio',
    target: '#advice',
    title: 'Right-size the AC',
    body: 'The peak hourly heat load becomes a nominal AC size and type, with placement guidance an installer can start from.',
  },
  {
    page: 'studio',
    target: '#schedule',
    title: 'A daily cooling schedule',
    body: 'Hour by hour: when to cool, when outside air is cool and dry enough to ventilate instead, and when to shade the window.',
  },
  {
    page: 'studio',
    target: '.tool-strip',
    title: 'More tools',
    body: 'Monthly use, solar panels and payback, upgrade costs, bill reading, heat safety in a power cut, AC health, a sun-path camera, the Ask Riwaq advisor in Arabic or English, smart-home control and a printable report.',
    tip: 'Open any of them; they all work in this demo.',
  },
  {
    page: 'rooms',
    target: '[data-action=homePlan]',
    title: 'The whole home',
    body: 'Add or scan several rooms, connect them through shared walls and get one cooling plan for the house. You can walk from room to room in 3D.',
  },
  {
    page: 'design',
    target: '#lab-canvas',
    title: 'Design before you build',
    body: 'The design lab models a whole building. Compare four orientations, glazing on each side, shade, insulation and passive Emirati ideas such as a barjeel or mashrabiya, and test them against 2050 heat.',
  },
  {
    target: '.utilities [data-action=language]',
    title: 'In Arabic and English',
    body: 'The whole interface switches to Arabic with a right-to-left layout.',
    tip: 'Press العربية to try it, and again to switch back.',
  },
  // The guest demo has no accounts, so only the full system stops here.
  ...(guestOnly
    ? []
    : [
        {
          title: 'Save and sync your projects',
          body: 'With a free account, your projects save automatically and sync across devices, and the online AI advisor and PDF reports turn on. Sign in with an email code or a username and password, and link both to one account from your profile. You can delete the account and its data at any time.',
          tip: 'Sign in or see your saved projects from Account & sync at the bottom of the page.',
        },
      ]),
  {
    page: 'studio',
    title: 'That’s Riwaq',
    body: guestOnly
      ? 'This demo runs entirely in your browser. The full system adds accounts, sync across devices, the online AI advisor and PDF reports. Try it online, or run it yourself with one double-click from the repository.'
      : 'Every tool you saw works now, as a guest or signed in.',
  },
];

export const useTour = create<{ step: number | null }>(() => ({ step: null }));
export const startTour = () => useTour.setState({ step: 0 });
const stopTour = () => useTour.setState({ step: null });
const go = (step: number) => useTour.setState({ step: Math.max(0, Math.min(steps.length - 1, step)) });

type Box = { x: number; y: number; w: number; h: number };
/** Tracks the target's position on screen, scrolling it into view once per step. */
function useTarget(target: string | undefined, key: string) {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    if (!target) {
      setBox(null);
      return;
    }
    let frame = 0;
    let scrolled = false;
    const tick = () => {
      const el = document.querySelector(target);
      if (el) {
        if (!scrolled) {
          // On phones the card is a bottom sheet, so bring the feature to the top of the screen.
          el.scrollIntoView({ block: window.innerWidth < 731 ? 'start' : 'center', behavior: 'smooth' });
          scrolled = true;
        }
        const r = el.getBoundingClientRect();
        const next = {
          x: Math.round(r.left),
          y: Math.round(r.top),
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
        setBox((prev) =>
          prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h
            ? prev
            : next,
        );
      } else setBox(null);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [target, key]);
  return box;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Picks a corner for the card that does not cover the highlighted element. */
function corner(box: Box | null) {
  if (!box || window.innerWidth < 731) return 'bottom-right';
  const w = 420,
    h = 300,
    vw = window.innerWidth,
    vh = window.innerHeight;
  const spots: [string, Box][] = [
    ['bottom-right', { x: vw - w, y: vh - h, w, h }],
    ['bottom-left', { x: 0, y: vh - h, w, h }],
    ['top-right', { x: vw - w, y: 80, w, h }],
    ['top-left', { x: 0, y: 80, w, h }],
  ];
  return (spots.find(([, s]) => !overlaps(s, box)) ?? spots[0])[0];
}

/** The guided demo tour. Start it with startTour(), or open any page with ?tour in the URL. */
export function Tour() {
  const step = useTour((s) => s.step);
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const current = step === null ? null : steps[step];
  const signedIn = useSync((s) => !!s.user);

  useEffect(() => {
    if (new URLSearchParams(location.search).has('tour')) startTour();
  }, []);
  useEffect(() => {
    const page = current?.page;
    if (!page) return;
    const here = path.endsWith('/design') ? 'design' : path.endsWith('/rooms') ? 'rooms' : 'studio';
    if (here !== page) void navigate({ to: `/${page}` });
  }, [current, path, navigate]);
  const box = useTarget(current?.target, `${step}:${path}`);
  const [, relayout] = useState(0);
  useLayoutEffect(() => {
    const resize = () => relayout((n) => n + 1);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  if (step === null || !current) return null;
  const first = step === 0;
  const last = step === steps.length - 1;
  const centered = !current.target;
  const pad = 8;
  return createPortal(
    <div className="tour" translate="no">
      {box ? (
        <div
          className="tour-spot"
          style={{ left: box.x - pad, top: box.y - pad, width: box.w + pad * 2, height: box.h + pad * 2 }}
        />
      ) : (
        <div className="tour-dim" />
      )}
      <section
        className={`tour-card ${centered ? 'center' : corner(box)}`}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
      >
        <button type="button" className="tour-close" aria-label="Close the tour" onClick={stopTour}>
          <Icon icon={X} size={18} />
        </button>
        {!first && !last && <p className="tour-count">{`${step} of ${steps.length - 2}`}</p>}
        <h2 id="tour-title">{current.title}</h2>
        <p>{current.body}</p>
        {last && !guestOnly && (
          <p>
            {signedIn
              ? 'Your projects save to your account and sync across your devices.'
              : 'As a guest, your changes stay on this page until you reload it. Create a free account to keep your projects and sync them across devices.'}
          </p>
        )}
        {current.tip && <p className="tour-tip">{current.tip}</p>}
        <div className="tour-progress" aria-hidden="true">
          <span style={{ width: `${(step / (steps.length - 1)) * 100}%` }} />
        </div>
        <div className="tour-actions">
          {first ? (
            <button type="button" className="btn" onClick={stopTour}>
              Explore on my own
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => go(step - 1)}>
              <Icon icon={ArrowLeft} size={16} />
              Back
            </button>
          )}
          {last ? (
            <>
              {guestOnly ? (
                <a className="btn" href={fullSystem} target="_blank" rel="noopener">
                  {import.meta.env.VITE_FULL_SYSTEM_URL ? 'Try the full system' : 'Get the full system'}
                  <Icon icon={ExternalLink} size={16} />
                </a>
              ) : (
                !signedIn && (
                  // Back to the sign-in page. A guest's changes are not kept, as the closing text says.
                  <a className="btn" href={import.meta.env.BASE_URL}>
                    Create an account
                  </a>
                )
              )}
              <button type="button" className="btn primary" onClick={stopTour}>
                Start exploring
              </button>
            </>
          ) : (
            <button type="button" className="btn primary" onClick={() => go(step + 1)}>
              {first ? 'Start the tour' : 'Next'}
              <Icon icon={ArrowRight} size={16} />
            </button>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
