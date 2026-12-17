import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bookmark,
  Box,
  Building2,
  ChevronRight,
  Expand,
  Flag,
  ListChecks,
  MapPin,
  Minimize,
  Plus,
  RotateCcw,
  RotateCw,
  Scan,
  ScanEye,
  Trees,
} from 'lucide-react';
import { Thermal } from '@riwaq/model';
import { Action } from '../../app/Action';
import { Icon } from '../../app/Icon';
import { commands, confirmAction, toggleExpand } from '../../app/commands';
import { closeDialog, openDialog } from '../../app/dialog';
import { fmt } from '../../app/format';
import { LegacyHtml, legacy, openLegacyDesignCoordinates } from '../../app/legacy';
import { city, evaluate, notify, project, remember, update, useProject, useStudio } from '../../app/store';
import { RiwaqScene } from '../../features/twin/scene';
import { ImpactPanel } from '../studio/ImpactPanel';
import { Sunlight } from '../studio/Sunlight';
import { BuildingFields, sections } from './BuildingFields';
import { ClimateBrief, compareOrientations, Loads, Passive, Rotation, Strategies } from './BuildingInsights';
import { DrawingForm, ReviewDesignForm, SaveDesignForm, openSurvey } from './DesignDialogs';
import { asDesign, readDesignInput, type Design, type Survey, type SurveyKind } from './designModel';

function BuildingPreview({ plan }: { plan: Design }) {
  const host = useRef<HTMLDivElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const expanded = useStudio((state) => state.expanded);
  const renderSeq = useStudio((state) => state.renderSeq);
  const {
    width,
    depth,
    height,
    facing,
    floors,
    ratios,
    shade,
    coolRoof,
    vegetation,
    glazing,
    wall,
    neighbour,
    palms,
    tower,
    screen,
    arcade,
    court,
    thick,
  } = plan;
  const glass = ratios.join(',');
  const previousRender = useRef(renderSeq);
  // Both pages share the renderer. Mount after the previous page's passive cleanup.
  useEffect(() => () => RiwaqScene.release(), []);
  useEffect(() => {
    if (!host.current) return;
    const scene = {
      width,
      depth,
      height,
      facing,
      floors,
      ratios: glass.split(',').map(Number),
      shade,
      coolRoof,
      vegetation,
      glazing,
      wall,
      neighbour,
      palms,
      tower,
      screen,
      arcade,
      court,
      thick,
    };
    RiwaqScene.show(host.current, scene, [], true, previousRender.current !== renderSeq);
    previousRender.current = renderSeq;
  }, [
    width,
    depth,
    height,
    facing,
    floors,
    glass,
    shade,
    coolRoof,
    vegetation,
    glazing,
    wall,
    neighbour,
    palms,
    tower,
    screen,
    arcade,
    court,
    thick,
    renderSeq,
  ]);

  return (
    <section id="visual" className={'visual model-view' + (expanded ? ' expanded' : '')}>
      <div className="vis-bar">
        <span className="studio-tag">
          <Icon icon={Box} /> Concept model
        </span>
        <button
          type="button"
          className="icon expand"
          ref={expandButton}
          data-action="expand"
          aria-label={expanded ? 'Close expanded view' : 'Expand building'}
          onClick={() => {
            toggleExpand();
            expandButton.current?.focus();
          }}
        >
          <Icon icon={expanded ? Minimize : Expand} />
        </button>
      </div>
      <div className="canvas-viewport" id="lab-canvas" ref={host} />
      <div className="vis-foot">
        <span id="area">
          {fmt(plan.width * plan.depth * plan.floors, 1)} m² · {plan.floors}{' '}
          {plan.floors === 1 ? 'floor' : 'floors'} · {Thermal.directions[plan.facing]} front
        </span>
        <button
          type="button"
          className="textbtn"
          data-turn="1"
          onClick={() => RiwaqScene.rotate(Math.PI / 4)}
        >
          <Icon icon={RotateCw} /> Rotate view
        </button>
      </div>
    </section>
  );
}

function Evidence({ kind, item, open }: { kind: SurveyKind; item?: Survey | null; open: () => void }) {
  return (
    <button className="evidence" data-lab={kind} onClick={open} type="button">
      {item?.image ? (
        <img src={item.image} alt="" />
      ) : (
        <i>
          <Icon icon={kind === 'site' ? Trees : Building2} />
        </i>
      )}
      <span>
        <strong>
          {item ? 'Review' : 'Add'} {kind} {item ? 'scan' : 'media'}
        </strong>
        <small>
          {item
            ? item.count + ' views · ' + item.note
            : kind === 'site'
              ? 'Photos or video of the plot'
              : 'Façade photos or walkthrough'}
        </small>
      </span>
      <Icon icon={item ? ChevronRight : Plus} />
    </button>
  );
}

// Phase 2b replaces this adapter with ToolStrip when the branches are combined.
function DesignTools() {
  return <LegacyHtml html={legacy.insights.bar()} />;
}

export function DesignPage() {
  const { lab, carbon } = useProject();
  const renderSeq = useStudio((state) => state.renderSeq);
  const [section, setSection] = useState(0);
  const [revision, setRevision] = useState(0);
  const fieldArea = useRef<HTMLDivElement>(null);
  const place = city();
  const plan = asDesign(lab.plan);
  const now = evaluate(plan, place);
  const base = evaluate({ ...lab.base, future: plan.future }, place);
  const directions = compareOrientations(plan, place);

  useEffect(() => {
    useStudio.setState({ impact: { now, base } });
  }, [now, base]);

  function changeField(event: FormEvent<HTMLDivElement>) {
    const input = event.target;
    if ((input instanceof HTMLInputElement || input instanceof HTMLSelectElement) && input.validity.valid)
      update(({ lab }) => {
        lab.plan = readDesignInput(asDesign(lab.plan), input);
      }, false);
  }
  function apply(patch: Partial<Design>) {
    remember();
    update(({ lab }) => {
      lab.plan = { ...lab.plan, ...structuredClone(patch) };
    }, false);
    setRevision((value) => value + 1);
    notify('Plan updated · ' + fmt(evaluate(project.lab.plan, city()).energy) + ' kWh/year');
  }
  function review(survey?: { kind: SurveyKind; evidence: Survey; patch: Partial<Design> }) {
    const draft = { ...asDesign(project.lab.plan), ...survey?.patch };
    openDialog(
      'Check your building inputs',
      <ReviewDesignForm
        initial={draft}
        checked={!survey && Boolean(project.lab.checked)}
        save={(changed, reference) =>
          update(({ lab }) => {
            if (survey) {
              lab[survey.kind] = survey.evidence;
              lab.base = { ...lab.base, ...survey.patch };
            }
            lab.plan = changed;
            if (reference) lab.base = structuredClone(changed);
            lab.checked = true;
          })
        }
      />,
    );
  }
  function survey(kind: SurveyKind) {
    openSurvey({
      kind,
      current: project.lab[kind],
      plan: asDesign(project.lab.plan),
      review: () => review(),
      clear: () =>
        confirmAction(
          'Clear scan?',
          'Removes the preview and notes. You can still edit the current inputs.',
          'Clear',
          () => {
            project.lab[kind] = null;
          },
        ),
      apply: (evidence, patch, edit) => {
        if (edit) {
          review({ kind, evidence, patch });
          return;
        }
        update(({ lab }) => {
          lab[kind] = evidence;
          lab.plan = { ...lab.plan, ...patch };
          lab.base = { ...lab.base, ...patch };
          lab.checked = false;
        });
        closeDialog();
      },
    });
  }
  function drawing() {
    openDialog(
      'Add a planned floor plan',
      <DrawingForm
        initial={project.lab.drawing}
        plan={asDesign(project.lab.plan)}
        save={(drawing, facing) => {
          const { width, depth } = drawing;
          update(({ lab }) => {
            lab.drawing = drawing;
            lab.plan = { ...lab.plan, width, depth, facing };
            lab.base = { ...lab.base, width, depth, facing };
            lab.checked = false;
          });
          notify('Footprint updated. Review building assumptions.');
        }}
      />,
    );
  }
  function save() {
    openDialog(
      'Save design',
      <SaveDesignForm
        index={project.lab.saved.length + 1}
        save={(name) => {
          update(({ lab }) => {
            lab.saved.push({ name, plan: structuredClone(lab.plan) });
          }, false);
          notify('Design added to this project.');
        }}
      />,
    );
  }
  function load(index: number) {
    update(({ lab }) => {
      lab.plan = structuredClone(lab.saved[index].plan);
    });
    fieldArea.current?.scrollIntoView({ block: 'center' });
  }

  return (
    <main className="wrap" id="main">
      <div className="titlebar lab-heading">
        <div>
          <div className="eyebrow">For building designers</div>
          <h1>Building design lab</h1>
          <p>Design for the desert, starting with whatever you know.</p>
        </div>
        <div className="actions">
          <Action
            id="location"
            label={'Site · ' + place.name}
            icon={MapPin}
            className="btn primary"
            onClick={commands.location}
          />
          <button type="button" data-lab="save" className="btn" onClick={save}>
            <Icon icon={Bookmark} />
            Save design
          </button>
        </div>
      </div>
      <section className="site-intro">
        <div className="site-top">
          <div>
            <span className="eyebrow">01 / Climate brief</span>
            <h2>Start with your site</h2>
            <p>
              Coordinates alone unlock climate-specific design guidance. Add a survey or a floor plan whenever
              you have one.
            </p>
          </div>
          <form
            id="site-coords"
            key={[place.requestedLat, place.requestedLon, place.lat, place.lon].join(',')}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              openLegacyDesignCoordinates(String(data.get('lat')), String(data.get('lon')));
            }}
          >
            <label>
              Latitude
              <input
                name="lat"
                type="number"
                step="any"
                min="-90"
                max="90"
                required
                defaultValue={place.requestedLat ?? place.lat}
              />
            </label>
            <label>
              Longitude
              <input
                name="lon"
                type="number"
                step="any"
                min="-180"
                max="180"
                required
                defaultValue={place.requestedLon ?? place.lon}
              />
            </label>
            <button type="submit" className="btn primary">
              <Icon icon={MapPin} /> Analyse site
            </button>
          </form>
        </div>
        <ClimateBrief plan={plan} place={place} />
      </section>
      <div className="section-kicker">
        <span>02 / Optional building information</span>
        <span>
          {lab.checked
            ? 'Inputs reviewed'
            : lab.site || lab.building || lab.drawing
              ? 'Estimates need review'
              : 'Example dimensions used'}
        </span>
      </div>
      <div className="inputs-strip">
        <Evidence kind="site" item={lab.site} open={() => survey('site')} />
        <Evidence kind="building" item={lab.building} open={() => survey('building')} />
        <button type="button" className="evidence" data-lab="drawing" onClick={drawing}>
          <i>
            <Icon icon={Scan} />
          </i>
          <span>
            <strong>{lab.drawing ? 'Review floor plan' : 'Add planned design'}</strong>
            <small>Floor plan image + scale</small>
          </span>
          <Icon icon={Plus} />
        </button>
        <button
          type="button"
          className={'evidence' + (lab.checked ? '' : ' uncertain')}
          data-lab="review"
          onClick={() => review()}
        >
          <i>
            <Icon icon={lab.checked ? ListChecks : ScanEye} />
          </i>
          <span>
            <strong>{lab.checked ? 'Edit all inputs' : 'Review assumptions'}</strong>
            <small>
              {lab.checked
                ? 'Edit building & baseline'
                : lab.site || lab.building
                  ? 'Check estimates and defaults'
                  : 'Example villa · edit dimensions'}
            </small>
          </span>
          <Icon icon={ChevronRight} />
        </button>
      </div>
      <div className="section-kicker">
        <span>03 / Explore cooling options</span>
        <span>Editable concept model</span>
      </div>
      <div className="workspace lab-space">
        <BuildingPreview plan={plan} />
        <Sunlight hidden={false} />
        <section className="panel lab-controls">
          <div className="row">
            <h2>Building settings</h2>
            <button
              className="textbtn"
              data-lab="reset"
              type="button"
              onClick={() =>
                confirmAction(
                  'Reset design?',
                  'Return to the starting design. Saved designs stay available.',
                  'Reset',
                  () => {
                    remember();
                    project.lab.plan = structuredClone(project.lab.base);
                  },
                )
              }
            >
              <Icon icon={RotateCcw} />
              Reset
            </button>
          </div>
          <div className="segments lab-tabs">
            {sections.map((name, i) => (
              <button
                key={name}
                type="button"
                data-lab={'tab' + i}
                aria-pressed={section === i}
                onClick={() => setSection(i)}
              >
                {name}
              </button>
            ))}
          </div>
          <div
            className="fields"
            id="lab-fields"
            ref={fieldArea}
            onInput={changeField}
            onBlur={(event) => {
              const input = event.target;
              if (!(input instanceof HTMLInputElement) || input.validity.valid) return;
              input.value = String(asDesign(project.lab.plan)[input.name as keyof Design] ?? '');
              notify('Outside the supported range. Restored your last value.');
            }}
          >
            <BuildingFields key={section + ':' + revision + ':' + renderSeq} plan={plan} section={section} />
          </div>
        </section>
      </div>
      <DesignTools />
      <Passive
        plan={plan}
        place={place}
        now={now}
        set={(key, value) => {
          remember();
          update(({ lab }) => {
            lab.plan = { ...lab.plan, [key]: value };
          }, false);
        }}
      />
      <ImpactPanel now={now} base={base} subject="design" />
      <Strategies
        plan={plan}
        place={place}
        now={now}
        options={directions}
        checked={lab.checked}
        site={lab.site}
        building={lab.building}
        drawing={lab.drawing}
        apply={apply}
        openDrawing={drawing}
        openPackage={commands.package}
      />
      <div className="bottom-grid">
        <Rotation options={directions} selected={plan.facing} pick={(facing) => apply({ facing })} />
        <Loads now={now} />
      </div>
      <section id="saved" className="panel below">
        <div className="row">
          <h2>Saved designs</h2>
          <button className="textbtn" type="button" data-lab="save" onClick={save}>
            <Icon icon={Bookmark} />
            Save design
          </button>
        </div>
        <p>
          Compare alternatives using the current site weather and rates. Sign in to save designs to your
          account.
        </p>
        {lab.saved.map(({ name, plan }, i) => {
          const energy = evaluate(plan, place).energy;
          return (
            <div className="saved-item" key={i}>
              <div>
                <strong translate="no">{name}</strong>
                <small>
                  {fmt(energy)} kWh/year · {fmt(energy * (carbon ?? 0.3))} kg CO₂ ·{' '}
                  {fmt(plan.width * plan.depth * (plan.floors ?? 1))} m²
                </small>
              </div>
              <button className="btn" type="button" data-lab={'load' + i} onClick={() => load(i)}>
                Load
              </button>
              <button
                className="textbtn"
                type="button"
                data-lab={'remove' + i}
                onClick={() =>
                  confirmAction(
                    'Remove saved design?',
                    'Your current plan will stay unchanged.',
                    'Remove',
                    () => {
                      project.lab.saved.splice(i, 1);
                    },
                  )
                }
              >
                Remove
              </button>
            </div>
          );
        })}
      </section>
      <div className="method-row">
        <span>Compare with your starting design at the same location.</span>
        <button
          className="textbtn"
          data-lab="baseline"
          type="button"
          onClick={() =>
            confirmAction(
              'Replace starting design?',
              'Use this design for all future comparisons.',
              'Use design',
              () => {
                project.lab.base = structuredClone(project.lab.plan);
              },
            )
          }
        >
          <Icon icon={Flag} />
          Use current design as baseline
        </button>
      </div>
    </main>
  );
}
