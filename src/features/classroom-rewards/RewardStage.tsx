import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { distribution, nextParticipant, remainingPrizes, tiers, type Activity, type Pending, type Pool, type Round } from '../../domain/classroomRewards';
import { Gashapon, SlotMachine, slotAnimationDuration } from './RewardMachines';
import { SlotArt, SlotIcon, useSlotArtPrefix } from './SlotIcon';
import './rewardStage.css';

type Entries = ReturnType<typeof distribution>;
const angleFor = (entries: Entries, id: string) => {
  let angle = 0;
  for (const entry of entries) {
    const sweep = entry.probability * 360;
    if (entry.id === id) return angle + sweep / 2;
    angle += sweep;
  }
  return 0;
};
const drawLabel = { wheel: '转动', gashapon: '转一下', slot: '拉一下' };
const outcomeLabel = { won: '中奖', thanks: '谢谢参与', cancelled: '已取消' };
export { outcomeLabel };

function Wheel({ entries, rotation, spinning }: { entries: Entries; rotation: number; spinning: boolean }) {
  const turn = Math.PI * 2;
  const point = (angle: number, radius: number) => [Math.sin(angle) * radius, -Math.cos(angle) * radius];
  let angle = 0;
  return <div className="qr-wheel-machine" aria-hidden="true">
    <span className="qr-wheel-sparkle" /><span className="qr-wheel-sparkle" />
    <div className="qr-wheel-stand" />
    <div className="qr-wheel-head">
      <svg viewBox="-200 -200 400 400" className="qr-wheel-disc"
        style={{ transform: 'rotate(' + rotation + 'deg)', transitionDuration: spinning ? wheelAnimationDuration + 'ms' : '0ms' }}>
        <circle r="199" fill="#e39b50" /><circle r="192" fill="#ffce79" /><circle r="177" fill="#fff8e7" />
        <circle r="171" fill="#f1e6d1" />
        {entries.map((entry, index) => {
          const start = angle;
          const width = entry.probability * turn;
          angle += width;
          const [x, y] = point((start + angle) / 2, 116);
          const color = tiers.find(tier => tier.id === entry.tier)?.color;
          return <g key={entry.id}>
            {entries.length === 1 ? <circle r="171" fill={color} /> : <path
              d={`M 0 0 L ${point(start, 171).join(' ')} A 171 171 0 ${width > Math.PI ? 1 : 0} 1 ${point(angle, 171).join(' ')} Z`}
              fill={color} stroke="#fff8e7" strokeWidth="3" />}
            {width > .17 && <text x={x} y={y} textAnchor="middle" dominantBaseline="central"
              fontSize="24" fontWeight="750" fill="#40344b" stroke="#fff8e7" strokeWidth="3" paintOrder="stroke">{index + 1}</text>}
          </g>;
        })}
      </svg>
      <div className="qr-wheel-hub" />
      <span className="qr-wheel-pointer" />
    </div>
  </div>;
}

const stageTitle = { wheel: '课堂奖励转盘', gashapon: '课堂扭蛋机', slot: '课堂奖励老虎机' };
const wheelAnimationDuration = 3100;
const animationDuration = { wheel: wheelAnimationDuration, gashapon: 2190, slot: slotAnimationDuration };
const fullTurn = 360;
const wrapRotation = (angle: number) => (angle % fullTurn + fullTurn) % fullTurn;

export function RewardStage({ activity, pool, rounds, pending, busy, onDraw, onFinish, onEnd, offlineControls, publicOptions }: {
  activity: Activity; pool: Pool; rounds: Round[]; pending: Pending | null; busy: boolean;
  onDraw: () => void; onFinish: (cancel: boolean) => void; onEnd?: () => void;
  publicOptions?: ReactNode;
  offlineControls?: { roster: ReactNode; pool: ReactNode; records: ReactNode };
}) {
  const [revealed, setRevealed] = useState(pending?.id);
  const iconPrefix = useSlotArtPrefix();
  const [projectionMessage, setProjectionMessage] = useState('');
  const projectionWindow = useRef<Window | null>(null);
  const entries = distribution(pool, rounds, activity.game);
  const student = activity.participants.find(item => item.id === pending?.studentId) ?? nextParticipant(activity, rounds);
  const publicResult = pending ?? rounds.filter(round => round.outcome !== 'cancelled').at(-1);
  const publicStudent = activity.participants.find(item => item.id === publicResult?.studentId);
  const spinning = Boolean(pending && revealed !== pending.id && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const hasDraws = !!student && entries.length > 0;
  const canDraw = !busy && !pending && hasDraws;
  const wheelPosition = useRef({ roundId: '', angle: 0 });
  const previousAngle = wheelPosition.current.angle;
  const rotation = activity.game === 'wheel' && pending && pending.id !== wheelPosition.current.roundId
    ? previousAngle + 4 * fullTurn + wrapRotation(-angleFor(entries, pending.prize.id) - previousAngle)
    : previousAngle;
  useLayoutEffect(() => {
    if (activity.game === 'wheel' && pending) wheelPosition.current = { roundId: pending.id, angle: rotation };
  }, [activity.game, pending, rotation]);
  const channel = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (!pending || !spinning) return;
    const timer = window.setTimeout(() => setRevealed(pending.id), animationDuration[activity.game]);
    return () => window.clearTimeout(timer);
  }, [activity.game, pending?.id, spinning]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    channel.current = new BroadcastChannel('qingsong-rewards-project-' + activity.id);
    return () => { channel.current?.close(); channel.current = null; };
  }, [activity.id]);

  const publicState = {
    title: activity.name, game: activity.game, entries: entries.map((entry, index) => ({ ...entry, id: String(index), name: '' })),
    rotation, spinning,
    symbol: publicResult?.slotSymbol,
    hasResult: Boolean(publicResult),
    capsule: !spinning && publicResult ? { prize: { tier: publicResult.prize.tier, name: publicResult.prize.name } } : null,
    result: publicResult && !spinning ? { student: publicStudent?.name ?? '', prize: publicResult.prize.name } : null,
  };
  useEffect(() => {
    channel.current?.postMessage(publicState);
    const listener = (event: MessageEvent) => {
      if (event.data === 'ready') channel.current?.postMessage(publicState);
    };
    const active = channel.current;
    active?.addEventListener('message', listener);
    return () => active?.removeEventListener('message', listener);
  });

  function openProjection() {
    if (typeof BroadcastChannel === 'undefined') {
      setProjectionMessage('当前浏览器无法同步投屏。可以在这里继续抽奖。');
      return;
    }
    if (projectionWindow.current && !projectionWindow.current.closed) {
      projectionWindow.current.focus();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('rewardProjection', activity.id);
    const tab = window.open(url, '_blank');
    if (!tab) {
      setProjectionMessage('投屏窗口被浏览器拦截。允许弹出窗口后重试，也可以在这里继续抽奖。');
      return;
    }
    tab.opener = null;
    projectionWindow.current = tab;
    setProjectionMessage('投屏已在新窗口打开。请把该窗口移到投影屏，在这里继续抽奖。');
  }

  return <div className="qr-stage">
    <section className={'qr-showcase qr-showcase-' + activity.game} aria-label="开奖">
      {!publicOptions && <p className="qr-stage-context">{student ? '轮到 ' + student.name : '轮次已完成'}</p>}
      <h3 className="qr-stage-title">{publicOptions ? activity.name : stageTitle[activity.game]}</h3>
      {activity.game === 'wheel' && <Wheel entries={entries} rotation={rotation} spinning={spinning} />}
      {activity.game === 'gashapon' && <Gashapon result={pending} spinning={spinning} onDraw={canDraw ? onDraw : undefined} />}
      {activity.game === 'slot' && <SlotMachine symbol={publicResult?.slotSymbol} hasResult={Boolean(publicResult)} spinning={spinning} onDraw={canDraw ? onDraw : undefined} />}
      <p className={'qr-result' + (spinning ? ' qr-result-visually-hidden' : '')} aria-live="polite">
        {spinning ? '开奖中…' : pending ? activity.game !== 'gashapon' && pending.prize.name
          : publicOptions && !entries.length ? '选项已抽完' : student && !entries.length ? '可抽奖品已用完' : ''}
      </p>
      <div className="qr-stage-controls">
        {!pending && (hasDraws || !onEnd
          ? <button className="qr-main-button" disabled={!canDraw} onClick={onDraw}>{drawLabel[activity.game]}</button>
          : <button className="qr-main-button" disabled={busy} onClick={onEnd}>结束抽奖</button>)}
        {spinning && <button className="qr-reveal-button" onClick={() => setRevealed(pending?.id)}>
          <span>直接揭晓</span>
          <span aria-hidden="true">开奖中…</span>
        </button>}
        {pending && !spinning && <>
          <button disabled={busy} onClick={() => onFinish(true)}>取消结果</button>
          <button className="qr-main-button" disabled={busy} onClick={() => onFinish(false)}>{publicOptions || pending.prize.kind === 'none' ? '确认结果' : '确认发奖'}</button>
        </>}
      </div>
    </section>
    <aside className="qr-stage-aside" aria-label={publicOptions ? "选项和记录" : "教师操作"}>
      {publicOptions ?? <>
      <section className="qr-stage-panel qr-stage-current">
        <h4>当前学生</h4><strong>{student ? student.name : '轮次已完成'}</strong>
        <p>第 {rounds.length + (student ? 1 : 0)} 轮</p>
      </section>
      <section className="qr-stage-panel qr-stage-roster">
        <details>
          <summary>参与名单（{activity.participants.length} 人）</summary>
          <ol>{activity.participants.map(item => <li key={item.id}><span>{item.name}</span><span>{item.number}　{item.drawCount ?? activity.passes} 次</span></li>)}</ol>
        </details>
        {offlineControls?.roster}
      </section>
      <section className="qr-stage-panel qr-stage-stock">
        <details open>
          <summary>剩余奖品</summary>
          {activity.game === 'slot' && <SlotArt prefix={iconPrefix} />}
          <ol>{remainingPrizes(pool, rounds).map(prize => {
            const index = entries.findIndex(entry => entry.id === prize.id);
            const symbol = activity.game === 'slot' ? Object.keys(pool.slotBindings).find(key => pool.slotBindings[key] === prize.id) : undefined;
            return <li key={prize.id}>
              <span className="qr-stage-stock-name">{symbol && <SlotIcon prefix={iconPrefix} symbol={symbol} />}
                {activity.game === 'wheel' && index >= 0 ? (index + 1) + '号 ' : ''}{prize.name}</span>
              <span>{prize.quantity - (pending?.prize.id === prize.id ? 1 : 0)} 份</span>
            </li>;
          })}</ol>
        </details>
        {offlineControls?.pool}
      </section>
      {offlineControls?.records}
      </>}
      <div className="qr-stage-panel qr-stage-projection-button">
        <button onClick={openProjection}>打开投屏</button>
        {onEnd && hasDraws && !pending && <button disabled={busy} onClick={onEnd}>结束抽奖</button>}
        {projectionMessage && <p role="status">{projectionMessage}</p>}
      </div>
    </aside>
  </div>;
}

export function Projection({ id }: { id: string }) {
  const [state, setState] = useState<{
    title: string; game: Activity['game']; entries: Entries; rotation: number; spinning: boolean;
    result: { student: string; prize: string } | null; symbol?: string; hasResult: boolean; capsule?: { prize: Pick<Pending['prize'], 'tier' | 'name'> } | null;
  }>();
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const room = new BroadcastChannel('qingsong-rewards-project-' + id);
    room.onmessage = event => { if (event.data && typeof event.data === 'object') setState(event.data); };
    room.postMessage('ready');
    return () => room.close();
  }, [id]);
  return <main className={'qr-showcase qr-projection qr-showcase-' + (state?.game ?? 'wheel')}>
    <h1>{state?.title ?? '等待课堂活动'}</h1>
    {state?.game === 'wheel' && <Wheel entries={state.entries} rotation={state.rotation} spinning={state.spinning} />}
    {state?.game === 'gashapon' && <Gashapon result={state.capsule} spinning={state.spinning} />}
    {state?.game === 'slot' && <SlotMachine symbol={state.symbol} hasResult={state.hasResult} spinning={state.spinning} />}
    <p className={'qr-result' + (state?.game === 'gashapon' ? ' qr-projection-caption' : '')} aria-live="polite">{state?.spinning ? '开奖中…' : state?.result && (state.game === 'gashapon' ? state.result.student : [state.result.student, state.result.prize].join('　'))}</p>
  </main>;
}
