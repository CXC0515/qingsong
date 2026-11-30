import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GlassButton } from '../../components/glass/Glass';
import '../../components/glass/runtime/liquid-glass.css';
import { games, lockRound, settleRound, tiers, type Activity, type ExportFile, type Pending, type Pool, type Round } from '../../domain/classroomRewards';
import { downloadFile } from './download';
import { outcomeLabel, Projection, RewardStage } from './RewardStage';
import { SlotBindings } from './SlotBindings';
import './offline.css';

const activity: Activity = JSON.parse(document.getElementById('qr-activity')!.textContent!);
const storageKey = 'qingsong-classroom-rewards:' + activity.kitId;
const uid = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('');
const now = () => new Date().toISOString();
interface State {
  pool: Pool; rounds: Round[]; pending: Pending | null; exported: number;
  participantIds?: string[];
}
const participantById = new Map(activity.participants.map(student => [student.id, student]));
const originalOrder = activity.participants.map(student => student.id);
const activeActivity = (state: State): Activity => ({
  ...activity, pool: state.pool, participants: (state.participantIds ?? originalOrder).flatMap(id => {
    const student = participantById.get(id);
    return student ? [student] : [];
  }),
});
let storageAvailable = true;
function restore(): State {
  try {
    const value = localStorage.getItem(storageKey);
    if (value) return JSON.parse(value);
  } catch { storageAvailable = false; }
  return { pool: activity.pool, rounds: [], pending: null, exported: 0 };
}

function Offline() {
  const [state, setState] = useState(restore);
  const latest = useRef(state);
  const [message, setMessage] = useState('');
  const [poolError, setPoolError] = useState('');
  const [rosterDraft, setRosterDraft] = useState<string[] | null>(null);
  const rosterDialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Pool | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  function update(value: State) {
    latest.current = value;
    setState(value);
    try { localStorage.setItem(storageKey, JSON.stringify(value)); }
    catch {
      storageAvailable = false;
      setMessage('浏览器无法保存进度，关闭前请导出记录。');
    }
  }
  useEffect(() => {
    const beforeClose = (event: BeforeUnloadEvent) => {
      const data = latest.current;
      if (!data.pending && data.rounds.length === data.exported) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const sync = (event: StorageEvent) => {
      if (event.key !== storageKey || !event.newValue) return;
      const data = JSON.parse(event.newValue) as State;
      latest.current = data;
      setState(data);
      setDraft(null);
      dialog.current?.close();
      rosterDialog.current?.close();
      setMessage('另一窗口已更新这场活动。');
    };
    window.addEventListener('beforeunload', beforeClose);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('beforeunload', beforeClose);
      window.removeEventListener('storage', sync);
    };
  }, []);
  useEffect(() => { if (draft && !dialog.current?.open) dialog.current?.showModal(); }, [draft]);

  useEffect(() => { if (rosterDraft && !rosterDialog.current?.open) rosterDialog.current?.showModal(); }, [rosterDraft]);

  function exportRounds() {
    const data = latest.current;
    if (!data.rounds.length || data.pending) return;
    const file: ExportFile = { format: 'qingsong-classroom-rewards', version: 1, kitId: activity.kitId!,
      activityId: activity.id, classId: activity.classId, game: activity.game, exportedAt: now(), rounds: data.rounds };
    downloadFile('课堂奖励-' + activity.date + '.json', new Blob([JSON.stringify(file)], { type: 'application/json' }));
    setMessage('已发起下载。请确认 JSON 文件已保存，再带回青松导入。');
    update({ ...data, exported: data.rounds.length });
  }

  const currentActivity = activeActivity(state);
  const thanksUsed = state.rounds.filter(round => round.outcome === 'thanks').length;

  return <main className="qr-offline">
    <header><h1>{activity.name}</h1><p>{activity.className}　{games[activity.game]}　离线活动</p></header>
    <RewardStage activity={currentActivity} {...state} busy={false} offlineControls={{
      roster: <GlassButton disabled={!!state.pending} onClick={() => setRosterDraft([...(state.participantIds ?? originalOrder)])}>改名单和顺序</GlassButton>,
      pool: <GlassButton disabled={!!state.pending} onClick={() => { setPoolError(''); setDraft(structuredClone(state.pool)); }}>调整奖池</GlassButton>,
      records: <section className="qr-stage-panel qr-offline-records">
        <details>
          <summary>本场记录（{state.rounds.length} 笔）</summary>
          <ol>{[...state.rounds].reverse().map(round =>
            <li key={round.id}><span>{participantById.get(round.studentId)?.name}　{round.prize.name}</span><span>{outcomeLabel[round.outcome]}</span></li>)}</ol>
        </details>
        <GlassButton disabled={!!state.pending || !state.rounds.length} onClick={exportRounds}>导出 JSON</GlassButton>
        <p role="status">{message || (storageAvailable ? '关闭页面前请导出记录。' : '本浏览器无法保存进度，关闭前请导出记录。')}</p>
      </section>,
    }} onDraw={() => {
      const data = latest.current;
      if (data.pending) return;
      const pending = lockRound(activeActivity(data), data.pool, data.rounds, uid(), now(), crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
      if (pending) update({ ...data, pending });
    }} onFinish={cancel => {
      const data = latest.current;
      if (!data.pending) return;
      update({ ...data, pending: null, rounds: [...data.rounds, settleRound(data.pending, cancel, now())] });
      if (storageAvailable) setMessage(cancel ? '本轮已取消，库存已退回。' : '本轮已记录，请在课后导出 JSON。');
    }} />
    <dialog ref={rosterDialog} aria-label="编辑参与名单" onClose={() => setRosterDraft(null)}>
      {rosterDraft && <form onSubmit={event => {
        event.preventDefault();
        if (!rosterDraft.length) return;
        update({ ...latest.current, participantIds: rosterDraft });
        rosterDialog.current?.close();
      }}>
        <h2>参与名单和顺序</h2>
        {[...rosterDraft, ...originalOrder.filter(id => !rosterDraft.includes(id))].map(id => {
          const student = participantById.get(id)!;
          const index = rosterDraft.indexOf(id);
          const move = (offset: number) => {
            const ordered = [...rosterDraft];
            [ordered[index], ordered[index + offset]] = [ordered[index + offset], ordered[index]];
            setRosterDraft(ordered);
          };
          return <div className="qr-offline-roster-row" key={id}>
            <label><input type="checkbox" checked={index >= 0} onChange={event =>
              setRosterDraft(event.target.checked ? [...rosterDraft, id] : rosterDraft.filter(candidate => candidate !== id))} />
              {student.number} {student.name}　{student.drawCount ?? activity.passes} 次
            </label>
            {index >= 0 && <>
              <GlassButton type="button" disabled={index === 0} onClick={() => move(-1)}>上移</GlassButton>
              <GlassButton type="button" disabled={index === rosterDraft.length - 1} onClick={() => move(1)}>下移</GlassButton>
            </>}
          </div>;
        })}
        <div className="qr-offline-actions">
          <GlassButton type="button" onClick={() => rosterDialog.current?.close()}>取消</GlassButton>
          <GlassButton variant="primary" type="submit" disabled={!rosterDraft.length}>保存名单</GlassButton>
        </div>
      </form>}
    </dialog>
    <dialog ref={dialog} aria-label="调整本场奖池" onClose={() => setDraft(null)}>
      {draft && <form onSubmit={event => {
        event.preventDefault();
        if (draft.prizes.some(prize => !prize.name.trim())) {
          setPoolError('奖品名称不能为空，本次未保存。');
          return;
        }
        update({ ...latest.current, pool: { ...draft, prizes: draft.prizes.map(prize => ({ ...prize, name: prize.name.trim() })) } });
        dialog.current?.close();
      }}>
        <h2>调整本场奖池</h2>
        {poolError && <p role="alert">{poolError}</p>}
        <div className="qr-offline-fields">
          <label>剩余谢谢参与<input type="number" min="0" max={10000 - thanksUsed} required value={Math.max(0, draft.thanks - thanksUsed)}
            onChange={event => setDraft({ ...draft, thanks: thanksUsed + Number(event.target.value) })} /></label>
          {tiers.map(tier => <label key={tier.id}>{tier.label}权重<input type="number" min="0" max="1000" required value={draft.weights[tier.id]}
            onChange={event => setDraft({ ...draft, weights: { ...draft.weights, [tier.id]: Number(event.target.value) } })} /></label>)}
        </div>
        {draft.prizes.map(prize => {
          const replace = (changes: Partial<typeof prize>) => {
            const slotBindings = { ...draft.slotBindings };
            if (changes.tier && changes.tier !== 'gold' && slotBindings['seven-red'] === prize.id) delete slotBindings['seven-red'];
            setDraft({ ...draft, slotBindings, prizes: draft.prizes.map(item => item.id === prize.id ? { ...item, ...changes } : item) });
          };
          const used = state.rounds.filter(round => round.prize.id === prize.id && round.outcome === 'won').length;
          return <fieldset key={prize.id}>
            <label>奖品名称<input required maxLength={120} value={prize.name} onChange={event => replace({ name: event.target.value })} /></label>
            <label>类型<select value={prize.kind} onChange={event => replace({ kind: event.target.value as 'physical' | 'voucher' })}><option value="physical">实物</option><option value="voucher">奖券</option></select></label>
            <label>等级<select value={prize.tier} onChange={event => replace({ tier: event.target.value as typeof prize.tier })}>{tiers.map(tier => <option key={tier.id} value={tier.id}>{tier.label}</option>)}</select></label>
            <label>剩余份数<input type="number" min="0" max={10000 - used} required value={Math.max(0, prize.quantity - used)} onChange={event => replace({ quantity: used + Number(event.target.value) })} /></label>
            <GlassButton type="button" onClick={() => setDraft({ ...draft, prizes: draft.prizes.filter(item => item.id !== prize.id),
              slotBindings: Object.fromEntries(Object.entries(draft.slotBindings).filter(([, id]) => id !== prize.id)) })}>移除奖品</GlassButton>
          </fieldset>;
        })}
        {activity.game === 'slot' && <SlotBindings pool={draft} onChange={setDraft} />}
        <div className="qr-offline-actions">
          <GlassButton type="button" disabled={draft.prizes.length >= 150} onClick={() => setDraft({ ...draft, prizes: [...draft.prizes, { id: uid(), name: '', kind: 'physical', tier: 'uncommon', quantity: 1 }] })}>添加奖品</GlassButton>
          <GlassButton type="button" onClick={() => dialog.current?.close()}>取消</GlassButton>
          <GlassButton variant="primary" type="submit">保存奖池</GlassButton>
        </div>
      </form>}
    </dialog>
  </main>;
}

const projection = new URLSearchParams(location.search).get('rewardProjection');
createRoot(document.getElementById('qr-root')!).render(projection === activity.id ? <Projection id={projection} /> : <Offline />);
