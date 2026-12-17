import {
  AirVent,
  ArrowRight,
  ArrowUpRight,
  Box,
  Camera,
  ChevronDown,
  Compass,
  Expand,
  Flag,
  Layers,
  MapPin,
  Maximize,
  ScanLine,
  SlidersHorizontal,
  Smartphone,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Thermal } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import { Action } from '../../app/Action';
import { Icon } from '../../app/Icon';
import {
  choose,
  commands,
  editRoom,
  nextStep,
  refineTwin,
  scan,
  setBaseline,
  skipGuide,
} from '../../app/commands';
import { clock, digits, fmt, unitText, unitType } from '../../app/format';
import { openEquipment } from '../../features/advice';
import { SchedulePanel } from '../../features/schedule';
import { openLargeCode, openRecorder } from '../../features/scan/capture';
import { ToolStrip } from '../../features/impact/ToolStrip';
import { city, current, evaluate, useProject, useStudio, type Entry, type Stats } from '../../app/store';
import { useTour } from '../../features/tour/Tour';
import { useSync } from '../../lib/sync';
import { CoolingSettings } from './Controls';
import { Curve } from './Curve';
import { ImpactPanel } from './ImpactPanel';
import { QrCode, recorderHref } from './QrCode';
import { Sunlight } from './Sunlight';
import { PhotoVisual, ScanVisual, hasCanvas } from './Visual';

const guideSteps = [
  { title: 'Confirm your location', id: 'location', label: 'Choose site', icon: MapPin },
  { title: 'Add or scan a room', id: 'scan', label: 'Scan room', icon: Camera },
  { title: 'Compare your savings', id: 'package', label: 'See upgrades', icon: Layers },
];
function Guide({ step }: { step: number }) {
  const { title, id, label, icon } = guideSteps[step];
  return (
    <div className="guide">
      <b>{`${step + 1} / 3`}</b>
      <strong>{title}</strong>
      <Action id={id} label={label} icon={icon} className="textbtn" onClick={commands[id]} />
      {step === 1 && (
        <Action id="new" label="Add manually" className="textbtn" onClick={() => editRoom(true)} />
      )}
      <Action
        id="nextStep"
        label={step === 2 ? 'Finish' : 'Next'}
        icon={ArrowRight}
        className="btn primary"
        onClick={nextStep}
      />
      <button data-action="skipGuide" className="icon" aria-label="Skip guide" onClick={skipGuide}>
        <Icon icon={X} />
      </button>
    </div>
  );
}

function TitleBar({ entry, r }: { entry: Entry; r: Room }) {
  const signedIn = useSync((s) => !!s.user);
  return (
    <div className="room-banner">
      <div className="room-info">
        <div className="eyebrow">
          {entry.sample
            ? 'Explore an example'
            : entry.reconstruction
              ? signedIn
                ? 'Your room scan · 3D layout saved, no images kept'
                : 'Your room scan · clears on reload'
              : 'Your cooling plan'}
        </div>
        <button className="room-title" data-action="choose" onClick={choose}>
          <h1>{r.name}</h1>
          <Icon icon={ChevronDown} />
        </button>
        <div id="metadata">
          <span>
            <Icon icon={Maximize} />
            {`${fmt(r.width * r.depth, 2)} m²`}
          </span>
          <b>·</b>
          <span>
            <Icon icon={Compass} />
            {`${Thermal.directions[r.facing]} facing`}
          </span>
          <b>·</b>
          <span>
            <Icon icon={Users} />
            {`${r.people} ${r.people === 1 ? 'person' : 'people'}`}
          </span>
        </div>
        <div className="room-actions">
          <Action
            id="scan"
            label="Scan my room"
            icon={ScanLine}
            className="btn primary desktop-scan"
            onClick={scan}
          />
          <Action
            id="recorder"
            label="Record room"
            icon={Video}
            className="btn primary phone-record"
            onClick={() => openRecorder()}
          />
          <Action id="scan" label="Upload" icon={Upload} className="btn phone-record" onClick={scan} />
          <Action
            id="edit"
            label={entry.reconstruction && !entry.edited ? 'Check estimates' : 'Edit room'}
            icon={SlidersHorizontal}
            onClick={() => editRoom()}
          />
          {entry.reconstruction && <Action id="refine" label="Refine 3D" icon={Box} onClick={refineTwin} />}
        </div>
      </div>
      <button
        className="phone-pass"
        data-action="phoneqr"
        aria-label="Enlarge the QR code to record on a phone"
        onClick={() => openLargeCode()}
      >
        <span className="code-image">
          <QrCode text={recorderHref()} />
        </span>
        <span>
          <b>
            <Icon icon={Smartphone} />
            Scan with your phone
          </b>
          <small>Record a walkthrough and see your 3D room on your phone.</small>
          <em>
            {'Enlarge code '}
            <Icon icon={Expand} />
          </em>
        </span>
      </button>
    </div>
  );
}

/** AC sizing brief (#advice). */
function Brief({ r, summary }: { r: Room; summary: Stats }) {
  return (
    <section className="panel below" id="advice">
      <div className="row">
        <h2>AC sizing estimate</h2>
        <Icon icon={AirVent} />
      </div>
      <strong className="unit-title">{unitText(summary)}</strong>
      <p>
        {summary.peak > 0
          ? `${unitType(r, summary)} · ${r.inverter ? 'Inverter' : 'Fixed speed'}`
          : 'Check the occupancy schedule and room inputs.'}
      </p>
      <p className="sub">{`Estimated peak ${digits(summary.peak / 1000)} kW thermal at ${clock(summary.peakHour)}.`}</p>
      <Action
        id="equipment"
        label="Placement & sizing"
        icon={ArrowUpRight}
        className="textbtn"
        onClick={() => openEquipment()}
      />
    </section>
  );
}

/** The Studio ("Home cooling") page. */
export function StudioPage() {
  const project = useProject();
  const view = useStudio((s) => s.view);
  // The first-run guide steps aside while the demo tour is open.
  const touring = useTour((s) => s.step) !== null;
  const renderSeq = useStudio((s) => s.renderSeq);
  const entry = current();
  const r = entry.plan;
  const place = city();
  const summary = evaluate(r, place);
  const base = evaluate(entry.base, place);
  const Visual = entry.reconstruction || entry.sample || !entry.image ? ScanVisual : PhotoVisual;
  return (
    <main className="wrap" id="main">
      {project.guide !== 3 && !touring && <Guide step={project.guide || 0} />}
      <TitleBar entry={entry} r={r} />
      <div className="workspace">
        <Visual key={renderSeq} entry={entry} r={r} summary={summary} />
        <Sunlight hidden={!(['room', 'photo'].includes(view) && hasCanvas(entry, view))} />
        <CoolingSettings room={r} />
      </div>
      <ToolStrip />
      <ImpactPanel now={summary} base={base} subject="room settings" />
      <div className="bottom-grid">
        <section className="panel below chart">
          <div className="row">
            <h2>Hourly electricity use</h2>
            <div className="legend">
              <span>Baseline</span>
              <span>Plan</span>
            </div>
          </div>
          <Curve summary={summary} base={base} place={place} />
        </section>
        <Brief r={r} summary={summary} />
      </div>
      <SchedulePanel />
      <div className="method-row">
        <span id="reference">{`Baseline · ${entry.base.temp}°C · ${entry.base.inverter ? 'Inverter AC' : 'Standard AC'} · ${entry.base.shade ? 'Shaded' : 'Unshaded'} windows`}</span>
        <Action
          id="baseline"
          label="Set plan as baseline"
          icon={Flag}
          className="textbtn"
          onClick={setBaseline}
        />
      </div>
    </main>
  );
}
