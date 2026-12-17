import { ArrowDownRight, ArrowUpRight, Calculator, Droplets, Info, Leaf, Wallet, Zap } from 'lucide-react';
import { Action } from '../../app/Action';
import { Icon } from '../../app/Icon';
import { help, setPeriod } from '../../app/commands';
import { digits, impactFigures, monthName, type Totals } from '../../app/format';
import { project } from '../../app/store';

const symbols = { zap: Zap, leaf: Leaf, wallet: Wallet, droplets: Droplets };

export function PeriodOptions() {
  const options = [
    ['day', 'Daily'],
    ['month', project.period === 'month' ? monthName() : 'Monthly'],
    ['year', 'Yearly'],
  ];
  return (
    <div className="segments">
      {options.map(([key, label]) => (
        <button
          key={key}
          data-period={key}
          aria-pressed={project.period === key}
          onClick={() => setPeriod(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** "Estimated impact": period switch, the four figures and everyday equivalents. */
export function ImpactPanel({ now, base, subject }: { now: Totals; base: Totals; subject: string }) {
  const { stats, equivalents } = impactFigures(now, base);
  return (
    <section className="impact panel" id="impact">
      <div className="row">
        <h2>
          {'Estimated impact '}
          <button className="inline-icon" data-action="help" aria-label="Impact assumptions" onClick={help}>
            <Icon icon={Info} />
          </button>
        </h2>
        <PeriodOptions />
      </div>
      <div className="figures" id="figures" aria-live="polite">
        {stats.map(({ icon, label, value, unit, diff, cls }) => (
          <div key={cls} className={`stat ${cls}`}>
            <div className="stat-label">
              <span>
                <Icon icon={symbols[icon]} />
              </span>
              {label}
            </div>
            <div className="value">
              {`${digits(value)} `}
              <small>{unit}</small>
            </div>
            {diff === null ? (
              <div className="caption">Potential recovery</div>
            ) : Math.abs(diff) < 0.005 ? (
              <div className="caption">Same as baseline</div>
            ) : (
              <div className={`delta ${diff < 0 ? 'worse' : ''}`}>
                <Icon icon={diff > 0 ? ArrowDownRight : ArrowUpRight} />
                {`${digits(Math.abs(diff))} ${unit} ${diff > 0 ? 'saved' : 'extra'}`}
                <span> vs. baseline</span>
              </div>
            )}
          </div>
        ))}
      </div>
      <button className="equiv" id="equiv" data-action="help" onClick={help}>
        {equivalents}
      </button>
      <div className="impact-note">
        <span>{`Compared with your starting ${subject} at this location.`}</span>
        <Action
          id="help"
          label="How is this calculated?"
          icon={Calculator}
          className="textbtn"
          onClick={help}
        />
      </div>
    </section>
  );
}
