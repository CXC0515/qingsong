import { isDemoRoute } from '../../demo/entry';
import { MeadowToolbar } from './Controls';
import { ChevronLeft, ChevronRight, Search, ZoomIn, ZoomOut, Monitor, Droplets } from 'lucide-react';
import { readGrowth } from '../../services/growthApi';
import { GlassButton } from '../../components/glass/Glass';
import { useState, useEffect, useRef } from 'react';
import { defaultDeductions, stageOf, stages, caps, type Pupil, type GrowthView } from '../../domain/growth';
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
  onGrowth,
  details,
  move,
  blocked,
  privateView = false,
}: {
  view: GrowthView;
  p: Pupil;
  exchange: (i: number) => void;
  water: (amount: number) => void;
  readonly: boolean;
  details?: () => void;
  move?: (delta: number) => void;
  blocked?: boolean;
  onGrowth?: () => void;
  privateView?: boolean;
}) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!move || blocked) return;
    const key = (e: KeyboardEvent) => {
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.defaultPrevented ||
        !scene.current?.getClientRects().length
      )
        return;
      if (
        (e.target as HTMLElement).closest('input,select,textarea,[contenteditable=true],[role=slider],[role=tablist]')
      )
        return;
      if (document.querySelector('dialog[open]') && !scene.current.matches('dialog:modal .gro-hero')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        move(e.key === 'ArrowLeft' ? -1 : 1);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [move, blocked]);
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
        <div className="gro-pupil-heading">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{p.name}</strong>
            {onGrowth && <GlassButton onClick={onGrowth}>个人成长</GlassButton>}
          </div>
          <small>{p.number} 号</small>
        </div>
        <span>{stages[stage]}</span>
      </div>
      <div
        ref={scene}
        className="gro-hero"
        onTouchStart={(e) => {
          const t = e.touches[0];
          touch.current =
            move && !blocked && e.touches.length === 1 && !(e.target as HTMLElement).closest('button')
              ? { x: t.clientX, y: t.clientY }
              : null;
        }}
        onTouchEnd={(e) => {
          const start = touch.current;
          touch.current = null;
          if (!start || blocked) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - start.x;
          if (Math.abs(dx) > Math.max(50, Math.abs(t.clientY - start.y) * 1.5)) move?.(dx < 0 ? 1 : -1);
        }}
        key={p.id + '-' + p.total}
      >
        <Pine stage={stage} />
        {move && (
          <>
            <GlassButton
              containerClassName="gro-step gro-prev"
              aria-label="上一位学生"
              disabled={blocked}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={22} />
            </GlassButton>
            <GlassButton
              containerClassName="gro-step gro-next"
              aria-label="下一位学生"
              disabled={blocked}
              onClick={() => move(1)}
            >
              <ChevronRight size={22} />
            </GlassButton>
          </>
        )}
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
        {!privateView && (
          <>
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
          </>
        )}
        {!readonly && (
          <>
            <div className="gro-quick gro-add" role="group" aria-label="浇灌">
              {[1, 2, 3, ...(rules.quick ?? [5, 10])].map((n, i) => (
                <GlassButton disabled={blocked} key={i} aria-label={'浇灌 ' + n + ' 分'} onClick={() => water(n)}>
                  +{n}
                </GlassButton>
              ))}
            </div>
            {!privateView && (
              <div className="gro-quick gro-sub" role="group" aria-label="扣分">
                {(rules.deductions ?? defaultDeductions).map((n, i) => (
                  <GlassButton key={i} disabled={blocked} aria-label={'扣 ' + n + ' 分'} onClick={() => water(-n)}>
                    −{n}
                  </GlassButton>
                ))}
              </div>
            )}
            <div className="gro-actions">
              {details && (
                <GlassButton onClick={details} disabled={blocked}>
                  积分明细
                </GlassButton>
              )}
              <GlassButton variant="primary" onClick={() => exchange(-1)}>
                兑换奖励
              </GlassButton>
            </div>
          </>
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
  interactive = false,
  batch,
  present,
}: {
  view: GrowthView;
  pick: (id: string) => void;
  selected: string;
  project: boolean;
  interactive?: boolean;
  batch?: () => void;
  present?: () => void;
}) {
  const searchBox = useRef<HTMLInputElement>(null);
  const [search, searching] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(false);
  const { layout, students, rules } = view;
  const [query, setQuery] = useState('');
  useEffect(() => {
    const area = viewport.current;
    const target = area?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (area && target && !project) {
      const dx = target.getBoundingClientRect().left - area.getBoundingClientRect().left;
      if (dx < 0 || dx + target.offsetWidth > area.clientWidth)
        area.scrollLeft += dx + (target.offsetWidth - area.clientWidth) / 2;
    }
  }, [selected, zoom, project]);
  const cols = layout.seats.length ? layout.columnCount : Math.min(8, Math.max(1, students.length));
  const rows = layout.seats.length ? layout.rowCount : Math.ceil(students.length / cols);
  const seats = layout.seats.length
    ? Array.from({ length: cols * rows }, (_, i) =>
        students.find(
          (p) =>
            p.id ===
            layout.seats.find((s) => s.seatIndex === (rows - 1 - Math.floor(i / cols)) * cols + (i % cols))?.studentId,
        ),
      )
    : students;
  const podium = [120, 121, 122, 123].map((n) =>
    students.find((p) => layout.seats.some((s) => s.seatIndex === n && s.studentId === p.id)),
  );
  const extra = students.filter((p) => !seats.includes(p) && !podium.includes(p));
  return (
    <div className="gro-box">
      {search && (
        <div className="gro-pad gro-line">
          <input
            ref={searchBox}
            autoFocus
            aria-label="查找学生"
            placeholder="姓名或学号"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            type="search"
          />
          <button
            onClick={() => {
              searching(false);
              setQuery('');
            }}
          >
            取消
          </button>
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
      <div className={project ? 'gro-screen' : 'gro-scene'}>
        <div ref={viewport} className="gro-scroll">
          <div
            className="gro-field"
            data-podium={podium.some(Boolean)}
            style={{
              minWidth: cols * (project ? 70 : zoom ? 110 : 52),
              minHeight: rows * 78 + (podium.some(Boolean) ? 90 : 0),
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
                    <button
                      key={p.id}
                      aria-pressed={!project && selected === p.id}
                      disabled={project && !interactive}
                      onClick={() => pick(p.id)}
                    >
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
                    disabled={project && !interactive}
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
        {!project && (
          <MeadowToolbar>
            <button
              aria-label="搜索学生"
              onClick={() => {
                searching(!search);
                setQuery('');
                if (!search) requestAnimationFrame(() => searchBox.current?.scrollIntoView({ block: 'center' }));
              }}
            >
              <Search size={18} />
            </button>
            <button aria-label={zoom ? '全班概览' : '放大'} onClick={() => setZoom(!zoom)}>
              {zoom ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
            </button>
            {batch && (
              <button onClick={batch}>
                <Droplets size={17} />
                批量浇灌
              </button>
            )}
            {present && (
              <button onClick={present}>
                <Monitor size={17} />
                投屏
              </button>
            )}
          </MeadowToolbar>
        )}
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

export function GrowthPreview({
  active,
  cls,
  id,
  open,
}: {
  active: boolean;
  cls: string;
  id: string;
  open: () => void;
}) {
  const [data, set] = useState<GrowthView>(),
    [failed, fail] = useState(false);
  const scroll = useRef<number>(undefined);
  useEffect(() => {
    if (!active || isDemoRoute()) return;
    if (scroll.current !== undefined) {
      document.querySelector('.qs-main')?.scrollTo(0, scroll.current);
      scroll.current = undefined;
    }
    let live = true;
    fail(false);
    readGrowth(cls, '', true)
      .then((v) => {
        if (live) set(v);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [active, cls, id]);
  const p = data?.students.find((x) => x.id === id);
  if (failed) return <small>成长信息暂时无法读取，学生档案未受影响。请重新打开画像。</small>;
  if (!p || !data) return null;
  const stage = stageOf(data.rules, p.total);
  return (
    <button
      className="gro-preview glass-panel"
      onClick={() => {
        scroll.current = document.querySelector('.qs-main')?.scrollTop;
        open();
      }}
    >
      <span className="gro-mini">
        <Pine stage={stage} />
      </span>
      <span>
        <strong>个人成长树</strong>
        <span>
          {stages[stage]}　可用 {p.balance} 分
        </span>
      </span>
      <span className="gro-fruits">
        {data.rules.costs.map((cost, i) => (cost <= p.balance ? <Cone key={i} tier={i} /> : null))}
      </span>
      <ChevronRight size={18} />
    </button>
  );
}
