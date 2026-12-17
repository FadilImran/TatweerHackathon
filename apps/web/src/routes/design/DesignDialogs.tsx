import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { Images, SlidersHorizontal } from 'lucide-react';
import { Thermal } from '@riwaq/model';
import { Action } from '../../app/Action';
import { Icon } from '../../app/Icon';
import { closeDialog, openDialog } from '../../app/dialog';
import { Checkbox, Numeric, Select } from '../../app/fields';
import { fmt } from '../../app/format';
import { notify } from '../../app/store';
import { RoomScan } from '../../features/scan/vision';
import type { Point, ScanFrame } from '../../features/scan/types';
import { BuildingFields, sections } from './BuildingFields';
import {
  readDesignInput,
  summarizeSurvey,
  type Design,
  type Drawing,
  type Survey,
  type SurveyKind,
} from './designModel';

export function SaveDesignForm({ index, save }: { index: number; save: (name: string) => void }) {
  return (
    <form
      id="name-design"
      className="modal-body"
      onSubmit={(event) => {
        event.preventDefault();
        save(String(new FormData(event.currentTarget).get('title') ?? '').trim() || 'Design');
        closeDialog();
      }}
    >
      <label className="field">
        Design name
        <input required maxLength={45} name="title" defaultValue={'Option ' + index} />
      </label>
      <div className="modal-actions">
        <button className="btn primary" type="submit">
          Save design
        </button>
      </div>
    </form>
  );
}

export function ReviewDesignForm({
  initial,
  checked,
  save,
}: {
  initial: Design;
  checked: boolean;
  save: (draft: Design, reference: boolean) => void;
}) {
  const [draft, setDraft] = useState(initial);
  function change(event: FormEvent<HTMLFormElement>) {
    const input = event.target;
    if ((input instanceof HTMLInputElement || input instanceof HTMLSelectElement) && input.validity.valid)
      setDraft((previous) => readDesignInput(previous, input));
  }
  return (
    <form
      id="check-lab"
      className="modal-body"
      onInput={change}
      onSubmit={(event) => {
        event.preventDefault();
        save(draft, new FormData(event.currentTarget).has('reference'));
        closeDialog();
      }}
    >
      <p className="notice">
        A camera can suggest visible shade or glass. Check dimensions, orientation, materials and use against
        the site plans.
      </p>
      {sections.map((section, i) => (
        <div key={section}>
          <h3>{section}</h3>
          <div className="fields">
            <BuildingFields section={i} plan={initial} />
          </div>
        </div>
      ))}
      <Checkbox name="reference" label="Use these inputs as my starting design" value={!checked} />
      <div className="modal-actions">
        <Action id="close" label="Cancel" onClick={closeDialog} />
        <button type="submit" className="btn primary">
          Save inputs
        </button>
      </div>
    </form>
  );
}

export function DrawingForm({
  initial,
  plan,
  save,
}: {
  initial?: Drawing | null;
  plan: Design;
  save: (drawing: Drawing, facing: number) => void;
}) {
  const [image, setImage] = useState(initial?.image ?? '');
  const [points, setPoints] = useState<Point[]>(initial?.points ?? []);
  const [aspect, setAspect] = useState(initial?.aspect ?? 1);
  const [width, setWidth] = useState(initial?.width ?? plan.width);
  const active = useRef(true);
  const revision = useRef(0);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const dx = points.length === 2 ? Math.abs(points[0][0] - points[1][0]) : 0;
  const dy = points.length === 2 ? Math.abs(points[0][1] - points[1][1]) : 0;
  const depth = (width * dy) / (dx * aspect);
  const valid = dx > 0.025 && dy > 0.025 && width >= 3 && width <= 100 && depth >= 3 && depth <= 100;
  async function upload(file: File) {
    const request = ++revision.current;
    const url = URL.createObjectURL(file);
    try {
      const source = new Image();
      source.src = url;
      await source.decode();
      if (!active.current || request !== revision.current) return;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1400 / Math.max(source.width, source.height));
      canvas.width = Math.round(source.width * scale);
      canvas.height = Math.round(source.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error('No canvas context');
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      setAspect(source.width / source.height);
      setImage(canvas.toDataURL('image/jpeg', 0.83));
      setPoints([]);
    } catch {
      if (active.current && request === revision.current) notify('Could not read this floor plan image.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function mark(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.querySelector('img')?.getBoundingClientRect();
    if (!box?.width || !box.height) return;
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    const point: Point = [
      clamp((event.clientX - box.left) / box.width),
      clamp((event.clientY - box.top) / box.height),
    ];
    setPoints((current) => (current.length === 2 ? [point] : [...current, point]));
  }
  return (
    <div className="modal-body">
      <p>
        Upload a floor plan, drawing or screenshot. Mark two opposite corners of the building footprint and
        enter the real width. We use the image aspect and your scale to estimate the depth. Irregular or
        multi-storey layouts need manual review.
      </p>
      <label className="lab-upload">
        Choose floor plan image
        <input
          type="file"
          id="plan-file"
          accept="image/*"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) void upload(file);
          }}
        />
      </label>
      <div id="plan-trace" className="plan-trace" onClick={mark}>
        {image && <img src={image} alt="Click two opposite footprint corners" />}
        {points.map(([x, y], i) => (
          <i key={i} style={{ left: 100 * x + '%', top: 100 * y + '%' }} />
        ))}
        {points.length === 2 && (
          <b
            style={{
              left: 100 * Math.min(points[0][0], points[1][0]) + '%',
              top: 100 * Math.min(points[0][1], points[1][1]) + '%',
              width: 100 * dx + '%',
              height: 100 * dy + '%',
            }}
          />
        )}
      </div>
      <form
        id="trace-form"
        onInput={(event) => {
          const input = event.target;
          if (input instanceof HTMLInputElement && input.name === 'width') setWidth(input.valueAsNumber);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          save(
            { image, points, aspect, width, depth: Math.round(depth * 100) / 100 },
            Number(new FormData(event.currentTarget).get('facing')),
          );
          closeDialog();
        }}
      >
        <div className="fields">
          <Numeric
            name="width"
            label="Real marked width (m)"
            value={initial?.width ?? plan.width}
            range={[3, 100]}
          />
          <Select name="facing" label="Front faces" options={Thermal.directions} value={plan.facing} />
        </div>
        <p id="trace-estimate" className="notice">
          {valid
            ? 'Estimated ' +
              fmt(width, 1) +
              ' × ' +
              fmt(Math.round(depth * 100) / 100, 1) +
              ' m. Check the drawing scale before continuing.'
            : 'Mark two opposite corners on the plan.'}
        </p>
        <div className="modal-actions">
          <Action id="close" label="Cancel" onClick={closeDialog} />
          <button id="trace-submit" className="btn primary" disabled={!valid}>
            Use footprint
          </button>
        </div>
      </form>
    </div>
  );
}

type SurveyActions = {
  kind: SurveyKind;
  current?: Survey | null;
  plan: Design;
  review: () => void;
  clear: () => void;
  apply: (evidence: Survey, patch: Partial<Design>, edit: boolean) => void;
};
function SurveySource({ actions }: { actions: SurveyActions }) {
  const { kind, current, clear, review } = actions;
  return (
    <div className="modal-body">
      <p>
        {kind === 'site'
          ? 'Show the plot, trees, and surrounding buildings.'
          : 'Show the outside of the front wall, including its windows. An interior window view can also suggest a starting value. Check which side it represents.'}{' '}
        Choose one or more photos or videos. Analysis stays on this device.
      </p>
      {current && (
        <div className="scan-result">
          {current.image && <img src={current.image} alt="Scan preview" />}
          <div>
            <strong>{current.note}</strong>
            <p>{current.detail}</p>
          </div>
        </div>
      )}
      <label className="lab-upload">
        <Icon icon={Images} />
        <strong>{current ? 'Replace media' : 'Choose photos or video'}</strong>
        <input
          type="file"
          accept="image/*,video/*"
          id="lab-files"
          multiple
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            if (files.length)
              openDialog('Reading ' + kind + ' views', <SurveyScan actions={actions} files={files} />);
          }}
        />
      </label>
      <div className="modal-actions">
        {current && (
          <button type="button" className="btn" data-lab={'clear-' + kind} onClick={clear}>
            Clear scan
          </button>
        )}
        <button type="button" className="btn primary" data-lab="review" onClick={review}>
          <Icon icon={SlidersHorizontal} />
          Review inputs
        </button>
      </div>
    </div>
  );
}
export function openSurvey(actions: SurveyActions) {
  openDialog(actions.kind === 'site' ? 'Site survey' : 'Building survey', <SurveySource actions={actions} />);
}

function SurveyScan({ actions, files }: { actions: SurveyActions; files: File[] }) {
  const [progress, setProgress] = useState('Preparing scan…');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const frames: ScanFrame[] = [];
        for (let i = 0; i < files.length; i++) {
          const next = await RoomScan.scan(
            files[i],
            (text) => {
              if (!signal.aborted) setProgress('File ' + (i + 1) + ' of ' + files.length + ' · ' + text);
            },
            signal,
          );
          if (signal.aborted) return;
          frames.push(...next);
        }
        if (signal.aborted) return;
        const result = summarizeSurvey(actions.kind, frames, actions.plan);
        const applicable = Object.keys(result.patch).length > 0;
        openDialog(
          'Review ' + actions.kind + ' scan',
          <div className="modal-body">
            <div className="frames">
              {frames.map((frame, i) => (
                <img
                  key={i}
                  width="110"
                  height="77"
                  style={{ objectFit: 'cover', borderRadius: 10 }}
                  src={frame.image}
                  alt="Sampled view"
                />
              ))}
            </div>
            <p>{result.evidence.detail}</p>
            <p className="notice">
              Low confidence · {result.outdoors} of {frames.length} views looked outdoors. Pixel coverage
              depends on the camera angle.{' '}
              {applicable
                ? 'Using this estimate updates the design and its baseline.'
                : 'Your current parameters will stay unchanged.'}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn warning"
                data-lab="review-result"
                onClick={() => actions.apply(result.evidence, result.patch, true)}
              >
                <Icon icon={SlidersHorizontal} />
                Check and edit
              </button>
              <button
                type="button"
                className="btn primary"
                id="use-scan"
                onClick={() => actions.apply(result.evidence, result.patch, false)}
              >
                {applicable ? 'Use estimate' : 'Keep current inputs'}
              </button>
            </div>
          </div>,
        );
      } catch (error) {
        if (!signal.aborted)
          openDialog(
            'Could not read this media',
            <div className="modal-body">
              <p>{error instanceof Error ? error.message : 'Could not read this media.'}</p>
              <button
                type="button"
                className="btn"
                data-lab={actions.kind}
                onClick={() => openSurvey(actions)}
              >
                Try again
              </button>
            </div>,
          );
      }
    })();
    return () => controller.abort();
  }, [actions, files]);
  return (
    <div className="modal-body processing">
      <span className="spin" />
      <h3 id="lab-progress">{progress}</h3>
      <Action id="close" label="Cancel" onClick={closeDialog} />
    </div>
  );
}
