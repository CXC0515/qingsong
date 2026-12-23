import { useEffect, useRef, useState } from 'react';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton } from '../../components/glass/Glass';
import type { Reward } from '../../domain/classroomRewards';
import { rewardsApi } from '../../services/classroomRewardsApi';

const stateLabel = { pending: '待兑奖', redeemed: '已兑奖', revoked: '已撤销' };
const time = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false });

export function RewardRecords({ records, onUpdate, onActivity }: {
  records: Reward[]; onUpdate: (record: Reward) => void; onActivity?: (id: string) => void;
}) {
  const [pendingOnly, setPendingOnly] = useState(false);
  const [target, setTarget] = useState<Reward | null>(null);
  const [action, setAction] = useState<Reward['events'][number]['action']>('redeem');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const attempt = useRef<{ id: string; key: string } | null>(null);
  const shown = pendingOnly ? records.filter(record => !record.expired && record.state === 'pending') : records;
  const label = target?.prize.kind === 'voucher' ? '确认核销' : '确认领取';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!target || busy) return;
    const key = JSON.stringify([target.id, action, note]);
    if (attempt.current?.key !== key) attempt.current = { id: crypto.randomUUID(), key };
    setError('');
    setBusy(true);
    try {
      const updated = await rewardsApi.transition(target, attempt.current.id, action, note);
      onUpdate(updated);
      setFeedback(updated.prize.name + '　' + stateLabel[updated.state]);
      setTarget(null);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="space-y-2">
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} />仅看待兑奖</label>
    {feedback && <p role="status" className="text-sm">{feedback}</p>}
    {!shown.length && <p className="text-sm text-slate-500">{pendingOnly ? '暂无待兑奖记录。' : '暂无获奖记录。'}</p>}
    {shown.map(record => <button type="button" key={record.id} disabled={record.expired}
      className="flex min-h-11 w-full min-w-0 items-start justify-between gap-2 rounded-xl border-[.5px] border-slate-300 p-3 text-left text-sm dark:border-zinc-700"
      onClick={() => {
        setError(''); setNote(''); setAction(record.state === 'redeemed' ? 'undo' : 'redeem'); setTarget(record);
      }}>
      <span className="min-w-0 break-words"><strong className="block">{record.prize.name}</strong>
        {record.studentName}　{record.activityName}<span className="block text-xs">中奖 {time(record.drawnAt)}</span>
        {record.state==='redeemed' && record.events.slice(-1).map(event=><span key={event.id} className="block text-xs">{record.prize.kind==='physical'?'领取':'核销'} {time(event.at)}</span>)}
      </span>
      <span className="shrink-0 text-xs font-semibold">{record.expired?'已失效':stateLabel[record.state]}</span>
    </button>)}
    {target && <ResponsiveDialog title={target.prize.name} busy={busy} onClose={() => setTarget(null)}>
      <form className="space-y-3" onSubmit={submit}>
        <p className="break-words text-sm">{target.studentName}　{target.className}　{stateLabel[target.state]}</p>
        <p className="break-words text-sm">来源场次　{target.activityName}　{time(target.drawnAt)}</p>
        {onActivity && <GlassButton type="button" disabled={busy} onClick={() => { onActivity(target.activityId); setTarget(null); }}>查看场次</GlassButton>}
        <ul className="space-y-1 text-sm">{target.events.map(event => <li className="break-words" key={event.id}>
          {{ redeem: '已兑奖', undo: '已更正为待兑奖', revoke: '已撤销' }[event.action]}　{time(event.at)}　{event.actor}{event.note && '　' + event.note}
        </li>)}</ul>
        {target.state === 'pending' && <label className="block text-sm">办理方式
          <select className="qr-input" value={action} onChange={event => setAction(event.target.value as typeof action)}>
            <option value="redeem">{label}</option><option value="revoke">撤销误发</option>
          </select>
        </label>}
        {target.state !== 'revoked' && <>
          <label className="block text-sm">{action !== 'redeem' ? '更正原因' : '备注（选填）'}
            <textarea className="qr-input" value={note} maxLength={500} required={action !== 'redeem'} onChange={event => setNote(event.target.value)} />
          </label>
          <GlassButton type="submit" variant="primary" disabled={busy}>{action === 'undo' ? '更正兑奖' : action === 'revoke' ? '确认撤销' : label}</GlassButton>
        </>}
        {error && <p role="alert" className="break-words text-sm">{error}</p>}
      </form>
    </ResponsiveDialog>}
  </div>;
}

export function StudentRewardRecords({ studentId, onActivity }: { studentId: string; onActivity: (id: string) => void }) {
  const [result, setResult] = useState<Reward[] | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setError('');
    rewardsApi.student(studentId).then(records => { if (live) setResult(records); })
      .catch(error => { if (live) setError(error.message); });
    return () => { live = false; };
  }, [studentId, retry]);
  return <section className="glass-panel space-y-2 rounded-2xl p-4">
    <h3 className="text-sm font-bold">获奖记录</h3>
    {error && <div role="alert" className="text-sm">{error} <GlassButton onClick={() => setRetry(value => value + 1)}>重新读取</GlassButton></div>}
    {result ? <RewardRecords records={result} onActivity={onActivity}
      onUpdate={reward => setResult(records => records?.map(record => record.id === reward.id ? reward : record) ?? null)} />
      : !error && <p role="status" className="text-sm">正在读取获奖记录…</p>}
  </section>;
}
