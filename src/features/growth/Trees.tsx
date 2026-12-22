import { useState, useEffect, useRef } from 'react';
import { stageOf, stages, caps, type Pupil, type GrowthView } from '../../domain/growth';
const pins = import.meta.glob('../../../docs/assets/growth/trees/*.png', { eager: true, import: 'default' }) as Record<
  string,
  string
>;
const trees = Object.keys(pins)
  .sort()
  .map((k) => pins[k]);
import normal from '../../../docs/assets/growth/cones/normal.png';
import silver from '../../../docs/assets/growth/cones/silver.png';
import gold from '../../../docs/assets/growth/cones/gold.png';
export function Cone({ tier }: { tier: number }) {
  return <img className="gro-cone" alt={caps[tier] + '松果'} src={[normal, silver, gold][tier]} />;
}
export function Pine({ stage }: { stage: number }) {
  return (
    <img
      className="gro-tree"
      alt={stages[stage]}
      style={{ height: [26, 34, 45, 56, 66, 79, 91][stage] + '%' }}
      src={trees[stage]}
    />
  );
}
export function Personal({
  view,
  p,
  exchange,
  water,
  readonly,
}: {
  view: GrowthView;
  p: Pupil;
  exchange: (i: number) => void;
  water: () => void;
  readonly: boolean;
}) {
  const previous = useRef({ id: p.id, total: p.total });
  const [gain, setGain] = useState(0);
  useEffect(() => {
    const old = previous.current;
    previous.current = { id: p.id, total: p.total };
    setGain(p.id === old.id ? Math.max(0, p.total - old.total) : 0);
    const timer = setTimeout(() => setGain(0), 850);
    return () => clearTimeout(timer);
  }, [p.id, p.total]);
  const { rules } = view;
  const stage = stageOf(rules, p.total),
    next = rules.levels[stage + 1],
    start = rules.levels[stage];
  const ripe = rules.costs.filter((x) => p.balance >= x);
  return (
    <div className="gro-box">
      <div className="gro-line gro-pad">
        <strong>
          {p.name}　<small>{p.number} 号</small>
        </strong>
        <span>{stages[stage]}</span>
      </div>
      <div className="gro-hero" key={p.id + '-' + p.total}>
        <Pine stage={stage} />
        {gain > 0 && (
          <span className="gro-drop" role="status">
            ＋{gain}
          </span>
        )}
        {ripe.map((cost, i) => (
          <button
            key={i}
            disabled={readonly}
            className="gro-hang"
            onClick={() => exchange(i)}
            title={cost + ' 分'}
            style={{
              left:
                'calc(50% + ' +
                (i - (ripe.length - 1) / 2) +
                ' * max(42px, ' +
                [8, 8, 8, 9, 10, 8, 12][stage] +
                'cqh))',
              bottom: (i % 2 ? [17, 19, 23, 28, 33, 36, 39] : [9, 10, 12, 15, 19, 22, 24])[stage] + '%',
            }}
          >
            <Cone tier={i} />
          </button>
        ))}
      </div>
      <div className="gro-pad gro-stack">
        <div className="gro-line">
          <span>
            可用 <b>{p.balance}</b> 分
          </span>
          <span>
            累计 <b>{p.total}</b> 分
          </span>
          <span>抽奖 {p.tickets} 次</span>
        </div>
        <progress max={next ? next - start : 1} value={next ? p.total - start : 1} />
        <small>
          {next ? '再得 ' + (next - p.total) + ' 分长成' + stages[stage + 1] : '已长成苍松'}　
          {p.balance < 0
            ? '后续积分先抵扣欠分'
            : ripe.length
              ? ripe.map((_, i) => caps[i] + '松果').join('、') + '已成熟'
              : '距普通松果还差 ' + (rules.costs[0] - p.balance) + ' 分'}
        </small>
        {!readonly && (
          <div className="gro-actions">
            <button className="gro-primary" onClick={water}>
              浇灌
            </button>
            <button onClick={() => exchange(-1)}>兑换奖励</button>
          </div>
        )}
      </div>
    </div>
  );
}
export function Forest({
  view,
  pick,
  selected,
  project,
}: {
  view: GrowthView;
  pick: (id: string) => void;
  selected: string;
  project: boolean;
}) {
  const [zoom, setZoom] = useState(false);
  const { layout, students, rules } = view;
  const [query, setQuery] = useState('');
  const cols = layout.seats.length ? layout.columnCount : Math.min(8, Math.max(1, students.length));
  const rows = layout.seats.length ? layout.rowCount : Math.ceil(students.length / cols);
  const seats = layout.seats.length
    ? Array.from({ length: cols * rows }, (_, i) =>
        students.find((p) => p.id === layout.seats.find((s) => s.seatIndex === i)?.studentId),
      )
    : students;
  const podium = [120, 121, 122, 123].map((n) =>
    students.find((p) => layout.seats.some((s) => s.seatIndex === n && s.studentId === p.id)),
  );
  const extra = students.filter((p) => !seats.includes(p) && !podium.includes(p));
  return (
    <div className="gro-box">
      {!project && (
        <div className="gro-line gro-pad">
          <strong>
            {layout.seats.length ? '班级松林' : '名册排列'}　{students.length} 人
          </strong>
          <input placeholder="姓名或学号" value={query} onChange={(e) => setQuery(e.target.value)} type="search" />
          <button onClick={() => setZoom(!zoom)}>{zoom ? '全班概览' : '放大'}</button>
        </div>
      )}
      {query && !project && (
        <div className="gro-line gro-pad">
          {students
            .filter((p) => (p.name + p.number).includes(query))
            .map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  pick(p.id);
                  setQuery('');
                }}
              >
                {p.name} {p.number}
              </button>
            ))}
        </div>
      )}
      <div className="gro-scroll">
        <div
          className="gro-field"
          style={{
            minWidth: cols * (project ? 70 : zoom ? 110 : 52),
            minHeight: project ? rows * 78 : undefined,
            height: project
              ? '100%'
              : zoom
                ? Math.max(580, rows * 145)
                : 'max(' + Math.max(410, rows * 82) + 'px, min(710px, 100dvh - 360px))',
          }}
        >
          {podium.some(Boolean) && (
            <div className="gro-podium">
              {podium.map((p, i) =>
                p ? (
                  <button key={p.id} disabled={project} onClick={() => pick(p.id)}>
                    <Pine stage={stageOf(rules, p.total)} />
                    <span>{p.name}</span>
                  </button>
                ) : (
                  <div key={i} />
                ),
              )}
            </div>
          )}
          <div
            className="gro-grid"
            style={{
              gridTemplateColumns: 'repeat(' + cols + ',minmax(0,1fr))',
              gridTemplateRows: 'repeat(' + rows + ',minmax(0,1fr))',
            }}
          >
            {seats.map((p, i) => {
              if (!p) return <div key={i} />;
              const tier = rules.costs.filter((v) => p.balance >= v).length - 1;
              return (
                <button
                  key={p.id}
                  className="gro-seat"
                  aria-label={p.name + ' ' + p.number}
                  aria-pressed={!project && p.id === selected}
                  disabled={project}
                  onClick={() => pick(p.id)}
                >
                  <Pine stage={stageOf(rules, p.total)} />
                  {tier >= 0 && <Cone tier={tier} />}
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {!!extra.length && !project && (
        <div className="gro-line gro-pad">
          未排座位{' '}
          {extra.map((p) => (
            <button key={p.id} onClick={() => pick(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
