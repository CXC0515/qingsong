import { useEffect, useRef, useState } from 'react';
import { distribution, games, nextParticipant, remainingPrizes, tiers, type Activity, type Pending, type Pool, type Round } from '../../domain/classroomRewards';
import { Gashapon, SlotMachine } from './RewardMachines';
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
  let angle = 0;
  const stops = entries.map(entry => {
    const start = angle;
    angle += entry.probability * 360;
    return { start, end: angle, color: tiers.find(tier => tier.id === entry.tier)!.color };
  });
  const background = stops.length ? 'conic-gradient(' + stops.map(stop => stop.color + ' ' + stop.start + 'deg ' + stop.end + 'deg').join(',') + ')' : '#eee8d6';
  return <div className="qr-wheel-stand" aria-hidden="true">
    <div className="qr-wheel-pointer" />
    <div className="qr-wheel" style={{ background, transform: 'rotate(' + rotation + 'deg)', transitionDuration: spinning ? '1650ms' : '0ms' }}>
      {stops.map(({ start, end }, index) => {
        if (end - start < 9) return null;
        const radians = (start + end) * Math.PI / 360;
        return <span key={entries[index].id} style={{ left: (50 + 34 * Math.sin(radians)) + '%', top: (50 - 34 * Math.cos(radians)) + '%' }}>{index + 1}</span>;
      })}
      <b className="qr-wheel-hub">★</b>
    </div>
    <div className="qr-wheel-foot" />
  </div>;
}

export function RewardStage({ activity, pool, rounds, pending, busy, onDraw, onFinish }: {
  activity: Activity; pool: Pool; rounds: Round[]; pending: Pending | null; busy: boolean;
  onDraw: () => void; onFinish: (cancel: boolean) => void;
}) {
  const [revealed, setRevealed] = useState(pending?.id);
  const [projection, setProjection] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  const entries = distribution(pool, rounds, activity.game);
  const student = activity.participants.find(item => item.id === pending?.studentId) ?? nextParticipant(activity, rounds);
  const publicResult = pending ?? rounds.filter(round => round.outcome !== 'cancelled').at(-1);
  const publicStudent = activity.participants.find(item => item.id === publicResult?.studentId);
  const spinning = Boolean(pending && revealed !== pending.id && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const canDraw = !projection && !busy && !pending && !!student && entries.length > 0;
  const rotation = pending ? 1440 - angleFor(entries, pending.prize.id) : 0;
  const channel = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (!pending || !spinning) return;
    const timer = window.setTimeout(() => setRevealed(pending.id), 1650);
    return () => window.clearTimeout(timer);
  }, [pending?.id, spinning]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    channel.current = new BroadcastChannel('qingsong-rewards-project-' + activity.id);
    return () => { channel.current?.close(); channel.current = null; };
  }, [activity.id]);

  const publicState = {
    title: activity.name, game: activity.game, entries: entries.map((entry, index) => ({ ...entry, id: String(index), name: '' })),
    rotation: spinning ? 0 : rotation, spinning,
    symbol: spinning ? undefined : publicResult?.slotSymbol,
    capsule: !spinning && publicResult ? { prize: { tier: publicResult.prize.tier } } : null,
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

  function toggleProjection() {
    if (projection) { setProjection(false); return; }
    const url = new URL(window.location.href);
    url.searchParams.set('rewardProjection', activity.id);
    if (typeof BroadcastChannel === 'undefined') { setProjection(true); return; }
    const tab = window.open(url, '_blank');
    if (!tab) { setProjection(true); surface.current?.scrollIntoView({ block: 'center' }); return; }
    tab.opener = null;
  }

  return <div className="qr-stage" ref={surface}>
    <div className="qr-showcase">
      <p className="qr-stage-title">{projection ? games[activity.game] : student ? '轮到 ' + student.name : '轮次已完成'}</p>
      {activity.game === 'wheel' && <Wheel entries={entries} rotation={rotation} spinning={spinning} />}
      {activity.game === 'gashapon' && <Gashapon result={pending} spinning={spinning} onDraw={canDraw ? onDraw : undefined} />}
      {activity.game === 'slot' && <SlotMachine symbol={spinning ? undefined : pending?.slotSymbol} spinning={spinning} onDraw={canDraw ? onDraw : undefined} />}
      <p className="qr-result" aria-live="polite">{spinning ? '开奖中…' : pending ? pending.prize.name
        : projection ? publicResult && [publicStudent?.name, publicResult.prize.name].join('　')
        : student && !entries.length ? '可抽奖品已用完' : ''}</p>
    </div>
    <div className="qr-stage-controls">
      {!projection && !pending && <button className="qr-main-button" disabled={!canDraw} onClick={onDraw}>{drawLabel[activity.game]}</button>}
      {!projection && spinning && <button onClick={() => setRevealed(pending?.id)}>直接揭晓</button>}
      {!projection && pending && !spinning && <>
        <button disabled={busy} onClick={() => onFinish(true)}>取消结果</button>
        <button className="qr-main-button" disabled={busy} onClick={() => onFinish(false)}>{pending.prize.kind === 'none' ? '确认结果' : '确认发奖'}</button>
      </>}
      <button onClick={toggleProjection}>{projection ? '退出投屏' : '打开投屏'}</button>
    </div>
    {!projection && <details className="qr-stage-stock" open>
      <summary>剩余奖品</summary>
      <ol>{remainingPrizes(pool, rounds).map(prize => {
        const index = entries.findIndex(entry => entry.id === prize.id);
        return <li key={prize.id}>{index >= 0 ? (index + 1) + '号 ' : ''}{prize.name} <span>{prize.quantity - (pending?.prize.id === prize.id ? 1 : 0)} 份</span></li>;
      })}</ol>
    </details>}
  </div>;
}

export function Projection({ id }: { id: string }) {
  const [state, setState] = useState<{
    title: string; game: Activity['game']; entries: Entries; rotation: number; spinning: boolean;
    result: { student: string; prize: string } | null; symbol?: string; capsule?: { prize: Pick<Pending['prize'], 'tier'> } | null;
  }>();
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const room = new BroadcastChannel('qingsong-rewards-project-' + id);
    room.onmessage = event => { if (event.data && typeof event.data === 'object') setState(event.data); };
    room.postMessage('ready');
    return () => room.close();
  }, [id]);
  return <main className="qr-showcase qr-projection">
    <h1>{state?.title ?? '等待课堂活动'}</h1>
    {state?.game === 'wheel' && <Wheel entries={state.entries} rotation={state.rotation} spinning={state.spinning} />}
    {state?.game === 'gashapon' && <Gashapon result={state.capsule} spinning={state.spinning} />}
    {state?.game === 'slot' && <SlotMachine symbol={state.symbol} spinning={state.spinning} />}
    <p className="qr-result" aria-live="polite">{state?.spinning ? '开奖中…' : state?.result && [state.result.student, state.result.prize].join('　')}</p>
  </main>;
}
