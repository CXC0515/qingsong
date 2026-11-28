import { useEffect, useRef, useState } from 'react';
import ClassPicker from '../../components/ClassPicker';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton, GlassSegments } from '../../components/glass/Glass';
import { defaultPool, distribution, games, rewardImportLimitBytes, slotSymbols, tiers, type Activity, type ActivityDetail, type Game, type Package, type Pool, type CataloguePrize } from '../../domain/classroomRewards';
import type { SchoolClass, Student } from '../../domain/types';
import { rewardsApi, type StartActivity } from '../../services/classroomRewardsApi';
import { downloadFile } from './download';
import { PoolEditor } from './PoolEditor';
import { PrizeCatalogue } from './PrizeCatalogue';
import { RewardRecords } from './RewardRecords';
import { outcomeLabel, RewardStage } from './RewardStage';
import './rewards.css';

type View = 'setup' | 'settings' | 'history' | 'import';
type SettingsView = 'catalogue' | 'packages';
const views: Array<{ value: View; label: string }> = [
  { value: 'setup', label: '新建抽奖' },
  { value: 'settings', label: '奖品设置' },
  { value: 'history', label: '活动记录' },
  { value: 'import', label: '导入记录' },
];
const settingsViews: Array<{ value: SettingsView; label: string }> = [
  { value: 'catalogue', label: '奖品池' },
  { value: 'packages', label: '奖品套餐' },
];
const dateNow = () => new Date().toLocaleDateString('sv-SE');
const idsFor = (students: Student[], classId: string) => students
  .filter(student => student.classId === classId && (!('enrollmentStatus' in student) || student.enrollmentStatus === 'active'))
  .sort((a, b) => a.studentNo.localeCompare(b.studentNo, 'zh-CN', { numeric: true })).map(student => student.id);

export default function ClassroomRewards({ classes, students, initialClassId, initialActivityId }: {
  classes: SchoolClass[]; students: Student[]; initialClassId: string; initialActivityId?: string;
}) {
  const [classId, setClass] = useState(initialClassId);
  const [participantIds, setParticipants] = useState(() => idsFor(students, initialClassId));
  const [view, setView] = useState<View>('setup');
  const [settingsView, setSettingsView] = useState<SettingsView>('catalogue');
  const [detail, setDetail] = useState<ActivityDetail | null>(null);
  const [packages, setPackages] = useState<Package[]>([]);
  const [catalogue, setCatalogue] = useState<CataloguePrize[]>([]);
  const [packageId, setPackageId] = useState('');
  const [packageDialog, setPackageDialog] = useState<{ id: string; revision: number; name: string } | null>(null);
  const [managedPackage, setManagedPackage] = useState<Package | null>(null);
  const [managedPool, setManagedPool] = useState<Pool>(defaultPool);
  const [pool, setPool] = useState<Pool>(defaultPool);
  const [game, setGame] = useState<Game>('wheel');
  const [name, setName] = useState('课堂奖励');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(dateNow);
  const [passes, setPasses] = useState(1);
  const [activityList, setActivityList] = useState<Activity[]>([]);
  const [filter, setFilter] = useState({ classId: '', from: '', to: '' });
  const [file, setFile] = useState<unknown>(null);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof rewardsApi.import>> | null>(null);
  const [imported, setImported] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const createAttempt = useRef<{ key: string; id: string } | null>(null);
  const drawAttempt = useRef<{ key: string; id: string } | null>(null);
  const selectedPackage = packages.find(item => item.id === packageId);
  const activeClasses = classes.filter(item => item.status === 'active');
  const studentsById = new Map(students.map(student => [student.id, student]));
  const currentRoster = idsFor(students, classId).map(id => studentsById.get(id)!);
  const rosterById = new Map(currentRoster.map(student => [student.id, student]));
  const selectedRoster = participantIds.flatMap(id => {
    const student = rosterById.get(id);
    return student ? [student] : [];
  });
  const available = distribution(pool, [], game).reduce((sum, item) => sum + item.quantity, 0);
  const plannedDraws = selectedRoster.length * passes;

  async function run(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch (error) { setError((error as Error).message); }
    finally { working.current = false; setBusy(false); }
  }

  async function loadSetup() {
    const [saved, prizes] = await Promise.all([rewardsApi.packages(), rewardsApi.catalogue()]);
    setPackages(saved);
    setCatalogue(prizes);
  }
  const readDetail = async (id: string) => setDetail(await rewardsApi.activity(id));
  useEffect(() => {
    void run(async () => {
      if (initialActivityId) await readDetail(initialActivityId);
      await loadSetup();
    });
  }, [initialActivityId]);

  async function readList() {
    const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
    setActivityList(await rewardsApi.activities(query));
  }

  function selectClass(id: string) {
    setClass(id);
    setParticipants(idsFor(students, id));
  }

  function moveStudent(index: number, offset: number) {
    const next = [...participantIds];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setParticipants(next);
  }

  async function start(source: Activity['source']) {
    await run(async () => {
      const config: Omit<StartActivity, 'id'> = { source, classId, participantIds, pool, game, date, name, reason, passes };
      const key = JSON.stringify(config);
      if (createAttempt.current?.key !== key) createAttempt.current = { key, id: crypto.randomUUID() };
      const activity = await rewardsApi.create({ ...config, id: createAttempt.current.id });
      if (source === 'offline') {
        const blob = await rewardsApi.html(activity.id);
        downloadFile(activity.name + '-' + activity.date + '.html', blob);
        setNotice('已发起下载，请确认 HTML 已保存。');
      } else await readDetail(activity.id);
      createAttempt.current = null;
    });
  }

  function openPackage(existing?: Package) {
    setPackageDialog(existing
      ? { id: existing.id, revision: existing.revision, name: existing.name }
      : { id: crypto.randomUUID(), revision: 0, name: '' });
  }

  function selectManagedPackage(id: string) {
    const existing = packages.find(item => item.id === id);
    setManagedPackage(existing ?? null);
    setManagedPool(existing ? structuredClone(existing.pool) : defaultPool());
  }

  async function saveCataloguePrize(prize: CataloguePrize) {
    let savedSuccessfully = false;
    await run(async () => {
      const saved = await rewardsApi.savePrize(prize);
      setCatalogue(items => items.some(item => item.id === saved.id)
        ? items.map(item => item.id === saved.id ? saved : item)
        : [...items, saved]);
      setNotice('预设奖品已保存。');
      savedSuccessfully = true;
    });
    return savedSuccessfully;
  }

  if (detail) {
    const { activity, rounds, rewards } = detail;
    const byStudent = new Map(activity.participants.map(student => [student.id, student]));
    return <div className="qr-workspace space-y-4" aria-busy={busy}>
      <div className="qr-actions">
        <GlassButton onClick={() => { setDetail(null); setError(''); setNotice(''); }}>返回工具箱</GlassButton>
        <GlassButton disabled={busy} onClick={() => void run(() => readDetail(activity.id))}>重新读取</GlassButton>
        {activity.source === 'offline' && <GlassButton disabled={busy} onClick={() => void run(async () =>
          downloadFile(activity.name + '-' + activity.date + '.html', await rewardsApi.html(activity.id)))}>下载原 HTML</GlassButton>}
      </div>
      <div><h2 className="break-words text-xl font-bold">{activity.name}</h2>
        <p className="text-sm">{activity.className}　{activity.date}　{games[activity.game]}　{activity.source === 'online' ? '在线' : '离线'}</p>
        {activity.reason && <p className="break-words text-sm">{activity.reason}</p>}
      </div>
      {error && <p role="alert" className="qr-message">{error}</p>}
      {notice && <p role="status" className="qr-message">{notice}</p>}
      {activity.source === 'online' && <RewardStage key={activity.id} activity={activity} pool={activity.pool} rounds={rounds} pending={activity.pending} busy={busy}
        onDraw={() => void run(async () => {
          const after = rounds.at(-1)?.sequence ?? 0;
          const key = activity.id + ':' + after;
          if (drawAttempt.current?.key !== key) drawAttempt.current = { key, id: crypto.randomUUID() };
          setDetail(await rewardsApi.draw(activity.id, drawAttempt.current.id, after));
          drawAttempt.current = null;
        })}
        onFinish={cancel => void run(async () => {
          if (!activity.pending) return;
          setDetail(await rewardsApi.finish(activity.id, activity.pending.id, cancel));
          setNotice(cancel ? '本轮已取消，库存已退回。' : '本轮已保存。');
        })} />}
      <section className="qr-box space-y-2"><h3 className="font-semibold">获奖记录</h3>
        <RewardRecords records={rewards} onUpdate={reward => setDetail(current => current && {
          ...current, rewards: current.rewards.map(item => item.id === reward.id ? reward : item),
        })} />
      </section>
      <details className="qr-box"><summary className="min-h-11 cursor-pointer">抽奖历史（{rounds.length} 笔）</summary>
        <ol className="space-y-2 text-sm">{rounds.map(round => <li className="break-words" key={round.id}>
          第 {round.sequence} 轮　{byStudent.get(round.studentId)?.name}（{byStudent.get(round.studentId)?.number}）　{round.prize.name}　{outcomeLabel[round.outcome]}{round.slotSymbol && '　' + slotSymbols[round.slotSymbol]}
        </li>)}</ol>
      </details>
      <details className="qr-box"><summary className="min-h-11 cursor-pointer">开场配置</summary>
        <p className="text-sm">每人 {activity.passes} 轮　最多中奖 {activity.pool.maxWins} 次　谢谢参与 {activity.pool.thanks} 份</p>
        <p className="text-sm">等级权重　{tiers.map(tier => tier.label + ' ' + activity.pool.weights[tier.id]).join('　')}</p>
        {activity.game === 'slot' && <p className="break-words text-sm">图案配对　{Object.entries(activity.pool.slotBindings).map(([symbol, prizeId]) =>
          slotSymbols[symbol] + ' → ' + activity.pool.prizes.find(prize => prize.id === prizeId)?.name).join('　') || '无'}</p>}
        <ul className="text-sm">{activity.pool.prizes.map(prize => <li className="break-words" key={prize.id}>{prize.name}　{prize.quantity} 份</li>)}</ul>
        <p className="text-sm">参与名单</p><ol className="text-sm">{activity.participants.map(student => <li key={student.id}>{student.number} {student.name}</li>)}</ol>
      </details>
    </div>;
  }

  return <div className="qr-workspace space-y-4" aria-busy={busy}>
    <GlassSegments label="课堂工具箱" value={view} options={views} onChange={next => {
      setView(next); setError(''); setNotice('');
      if (next === 'history') void run(readList);
    }} />
    {error && <div role="alert" className="qr-message">{error}</div>}
    {notice && <div role="status" className="qr-message">{notice}</div>}
    {view === 'setup' && <>
      <section className="qr-box space-y-3">
        <h2 className="font-semibold">活动信息</h2>
        <div className="qr-fields">
          <label>活动名称<input className="qr-input" maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
          <label>日期<input className="qr-input" type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
          <label>发奖原因（选填）<input className="qr-input" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
          <label>玩法<select className="qr-input" value={game} onChange={event => setGame(event.target.value as Game)}>
            {Object.entries(games).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
          <label>每人轮次<input className="qr-input" type="number" min={1} max={20} value={passes} onChange={event => setPasses(Number(event.target.value))} /></label>
        </div>
        <ClassPicker classes={activeClasses} value={classId} onChange={selectClass} />
        <details><summary className="min-h-11 cursor-pointer py-2">参与名单（{participantIds.length} 人）</summary>
          <div className="qr-actions">
            <GlassButton onClick={() => setParticipants(idsFor(students, classId))}>全选并按学号排列</GlassButton>
            <GlassButton onClick={() => setParticipants([])}>清空</GlassButton>
            <GlassButton disabled={participantIds.length < 2} onClick={() => {
              const next = [...participantIds];
              for (let index = next.length - 1; index > 0; index--) {
                const other = Math.floor(Math.random() * (index + 1));
                [next[index], next[other]] = [next[other], next[index]];
              }
              setParticipants(next);
            }}>随机排序</GlassButton>
          </div>
          {[...selectedRoster,
            ...currentRoster.filter(student => !participantIds.includes(student.id))].map(student => {
              const index = participantIds.indexOf(student.id);
              return <div className="qr-list-row" key={student.id}>
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={index >= 0} onChange={event =>
                  setParticipants(event.target.checked ? [...participantIds, student.id] : participantIds.filter(id => id !== student.id))} />
                  {index >= 0 ? (index + 1) + '. ' : ''}{student.studentNo} {student.name}</label>
                {index >= 0 && <div className="qr-actions">
                  <GlassButton disabled={index === 0} onClick={() => moveStudent(index, -1)}>上移</GlassButton>
                  <GlassButton disabled={index === participantIds.length - 1} onClick={() => moveStudent(index, 1)}>下移</GlassButton>
                </div>}
              </div>;
            })}
        </details>
      </section>
      <section className="qr-box space-y-3">
        <div className="qr-list-row">
          <label className="text-sm font-semibold">本场奖池
            <select className="qr-input" aria-label="套用奖池套餐" disabled={busy} value={packageId} onChange={event => {
              const selected = packages.find(item => item.id === event.target.value);
              setPackageId(event.target.value);
              setPool(selected ? structuredClone(selected.pool) : defaultPool());
            }}><option value="">空白奖池</option>{packages.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          </label>
          <GlassButton disabled={busy} onClick={() => openPackage()}>{selectedPackage ? '另存为新套餐' : '保存为新套餐'}</GlassButton>
        </div>
        <PoolEditor pool={pool} catalogue={catalogue} onChange={setPool} showBindings={game === 'slot'} />
      </section>
      {plannedDraws > 0 && available < plannedDraws && <p className="text-sm">当前可抽 {available} 份，计划最多抽 {plannedDraws} 次。{available > 0 ? '抽完即停。' : '请先添加可抽奖品或「谢谢参与」。'}</p>}
      <div className="qr-actions">
        <GlassButton variant="primary" disabled={busy || !classId || !participantIds.length || !available} onClick={() => void start('online')}>在线开抽</GlassButton>
        <GlassButton disabled={busy || !classId || !participantIds.length || !available} onClick={() => void start('offline')}>下载离线 HTML</GlassButton>
      </div>
    </>}
    {view === 'settings' && <section aria-label="奖品设置内容" className="space-y-3">
      <GlassSegments label="奖品设置" value={settingsView} options={settingsViews} onChange={next => {
        setSettingsView(next);
        setError('');
        setNotice('');
      }} />
      {settingsView === 'catalogue' && <PrizeCatalogue prizes={catalogue} busy={busy} error={error} onSave={saveCataloguePrize} />}
      {settingsView === 'packages' && <section className="qr-box space-y-3">
        <div className="qr-list-row">
          <label className="text-sm font-semibold">我的奖品套餐
            <select className="qr-input" disabled={busy} value={managedPackage?.id ?? ''} onChange={event => selectManagedPackage(event.target.value)}>
              <option value="">新建套餐</option>{packages.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <div className="qr-actions">
            {managedPackage && <GlassButton disabled={busy} onClick={() => openPackage(managedPackage)}>更新原套餐</GlassButton>}
            <GlassButton disabled={busy} onClick={() => openPackage()}>{managedPackage ? '另存为新套餐' : '保存为新套餐'}</GlassButton>
          </div>
        </div>
        <PoolEditor pool={managedPool} catalogue={catalogue} onChange={setManagedPool} showWeights showBindings />
      </section>}
    </section>}
    {view === 'history' && <>
      <div className="qr-fields">
        <ClassPicker classes={classes} value={filter.classId} allowAll onChange={classId => setFilter({ ...filter, classId })} />
        <label>起始日期<input type="date" className="qr-input" value={filter.from} onChange={event => setFilter({ ...filter, from: event.target.value })} /></label>
        <label>结束日期<input type="date" className="qr-input" value={filter.to} onChange={event => setFilter({ ...filter, to: event.target.value })} /></label>
      </div>
      <GlassButton disabled={busy} onClick={() => void run(readList)}>查询活动</GlassButton>
      {!busy && !activityList.length && <p className="text-sm">暂无活动记录。</p>}
      <ul className="space-y-2">{activityList.map(activity => <li className="qr-box qr-list-row" key={activity.id}>
        <span><strong className="block">{activity.name}</strong><span className="text-sm">{activity.className}　{activity.date}　{activity.source === 'offline' ? '离线' : '在线'}</span></span>
        <GlassButton disabled={busy} onClick={() => void run(() => readDetail(activity.id))}>查看活动</GlassButton>
      </li>)}</ul>
    </>}
    {view === 'import' && <>
      <label className="block text-sm">选择离线抽奖记录
        <input className="qr-input" type="file" accept=".json,application/json" disabled={busy} onChange={event => {
          const selected = event.target.files?.[0];
          event.target.value = '';
          setFile(null); setPreview(null); setImported(false);
          if (!selected) return;
          void run(async () => {
            if (selected.size > rewardImportLimitBytes) throw new Error('文件超过 8 MB，本次未导入。');
            let data: unknown;
            try { data = JSON.parse(await selected.text()); } catch { throw new Error('这个文件无法读取为 JSON，本次未导入。请重新选择。'); }
            setPreview(await rewardsApi.import(data, false));
            setFile(data);
          });
        }} />
      </label>
      {preview && <>
        {(imported || preview.rows.every(row => row.status === 'duplicate')) && <p role="status" className="text-sm">本次新增 {preview.added} 笔。{preview.rows.some(row => row.status === 'invalid') ? '失败项未保存，请核对逐笔提示。' : ''}</p>}
        <ul className="space-y-2">{preview.rows.map((row, index) => <li key={row.id + ':' + index} className="qr-box break-words text-sm">
          <strong>{row.student}　{row.prize}　{row.outcome && outcomeLabel[row.outcome]}</strong>
          <p>{row.status === 'ready' ? (imported ? '已导入' : '可导入') : row.status === 'duplicate' ? '已存在' : row.message}</p>
          {row.status === 'invalid' && <p className="text-xs">记录 {row.id}</p>}
        </li>)}</ul>
        <div className="qr-actions">
          <GlassButton variant="primary" disabled={busy || imported || !preview.rows.some(row => row.status === 'ready')} onClick={() => void run(async () => {
            setPreview(await rewardsApi.import(file, true)); setImported(true);
          })}>确认导入有效记录</GlassButton>
          <GlassButton disabled={busy} onClick={() => void run(() => readDetail(preview.activityId))}>查看活动</GlassButton>
        </div>
      </>}
    </>}
    {packageDialog && <ResponsiveDialog title={packageDialog.revision ? '更新原套餐' : '保存为新套餐'} busy={busy} onClose={() => setPackageDialog(null)}>
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          const saved = await rewardsApi.savePackage({ ...packageDialog, pool: view === 'settings' ? managedPool : pool });
          setPackages(items => [...items.filter(item => item.id !== saved.id), saved]);
          if (view === 'settings') setManagedPackage(saved);
          else setPackageId(saved.id);
          setPackageDialog(null);
          setNotice('奖池套餐已保存。');
        });
      }}>
        <label className="block text-sm">套餐名称<input className="qr-input" required maxLength={120} value={packageDialog.name} onChange={event => setPackageDialog({ ...packageDialog, name: event.target.value })} /></label>
        {error && <p role="alert" className="qr-message">{error}</p>}
        <GlassButton type="submit" variant="primary" disabled={busy}>保存套餐</GlassButton>
      </form>
    </ResponsiveDialog>}
  </div>;
}
