import {readGrowth} from '../../services/growthApi'
import { ArrowLeft, ChevronsUpDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton, GlassSegments } from '../../components/glass/Glass';
import { defaultPool, distribution, games, nextParticipant, rewardImportLimitBytes, slotSymbols, tiers, type Activity, type ActivityDetail, type Game, type Package, type Pool, type CataloguePrize } from '../../domain/classroomRewards';
import type { SchoolClass, Student } from '../../domain/types';
import { rewardsApi, type StartActivity } from '../../services/classroomRewardsApi';
import { mathPrizePreset } from './mathPrizePreset';
import { downloadFile } from './download';
import { DrawCountDialog } from './DrawCountDialog';
import { PoolEditor } from './PoolEditor';
import { PrizeCatalogue } from './PrizeCatalogue';
import { RewardRecords } from './RewardRecords';
import { outcomeLabel, RewardStage } from './RewardStage';
import './rewards.css';

type View = 'setup' | 'settings' | 'history';
type SettingsView = 'catalogue' | 'packages';
const views: Array<{ value: View; label: string }> = [
  { value: 'setup', label: '新建抽奖' },
  { value: 'settings', label: '奖品设置' },
  { value: 'history', label: '活动记录' },
];
const settingsViews: Array<{ value: SettingsView; label: string }> = [
  { value: 'catalogue', label: '奖品池' },
  { value: 'packages', label: '奖品套餐' },
];
const activityStatus = (activity: Activity) => activity.source === 'offline' ? '离线'
  : activity.endedAt ? '在线（已结束）' : '在线（抽奖中）';
const mathPresetOption = <option value={mathPrizePreset.id}>{mathPrizePreset.name}（内置）</option>;
const dateNow = () => new Date().toLocaleDateString('sv-SE');
const idsFor = (students: Student[], classId: string) => students
  .filter(student => student.classId === classId && (!('enrollmentStatus' in student) || student.enrollmentStatus === 'active'))
  .sort((a, b) => a.studentNo.localeCompare(b.studentNo, 'zh-CN', { numeric: true })).map(student => student.id);

export default function ClassroomRewards({ classes, students, initialClassId, initialActivityId, onBackToToolbox }: {
  classes: SchoolClass[]; students: Student[]; initialClassId: string; initialActivityId?: string;
  onBackToToolbox: () => void;
}) {
  const [classId, setClass] = useState(initialClassId);
  const [participantIds, setParticipants] = useState(() => idsFor(students, initialClassId));
  const [view, setView] = useState<View>(initialActivityId ? 'history' : 'setup');
  const [settingsView, setSettingsView] = useState<SettingsView>('catalogue');
  const [stageOpen, setStageOpen] = useState(false);
  const [startSource, setStartSource] = useState<Activity['source'] | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [detail, setDetail] = useState<ActivityDetail | null>(null);
  const [packages, setPackages] = useState<Package[]>([]);
  const [catalogue, setCatalogue] = useState<CataloguePrize[]>([]);
  const [packageId, setPackageId] = useState('');
  const [packageDialog, setPackageDialog] = useState<{ id: string; revision: number; name: string } | null>(null);
  const [managedPackageId, setManagedPackageId] = useState('');
  const [managedPool, setManagedPool] = useState<Pool>(defaultPool);
  const [pool, setPool] = useState<Pool>(defaultPool);
  const [game, setGame] = useState<Game>('wheel');
  const [name, setName] = useState('课堂奖励');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(dateNow);
  const [useTickets,useEarned]=useState(false)
  const [passes, setPasses] = useState(1);
  const [drawCounts, setDrawCounts] = useState<Record<string, number>>({});
  const [countEditor, setCountEditor] = useState<{ studentId?: string; title: string; count: number; canReset: boolean } | null>(null);
  const [activityList, setActivityList] = useState<Activity[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const [filter, setFilter] = useState({ classId: '', from: '', to: '' });
  const [importOpen, setImportOpen] = useState(false);
  const [file, setFile] = useState<unknown>(null);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof rewardsApi.import>> | null>(null);
  const [imported, setImported] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const createAttempt = useRef<{ key: string; id: string } | null>(null);
  const drawAttempt = useRef<{ key: string; id: string } | null>(null);
  const packageChoices = [mathPrizePreset, ...packages];
  const managedPackage = packages.find(item => item.id === managedPackageId);
  const activeClasses = classes.filter(item => item.status === 'active');
  const studentsById = new Map(students.map(student => [student.id, student]));
  const currentRoster = idsFor(students, classId).map(id => studentsById.get(id)!);
  const rosterById = new Map(currentRoster.map(student => [student.id, student]));
  const selectedRoster = participantIds.flatMap(id => {
    const student = rosterById.get(id);
    return student ? [student] : [];
  });
  const available = distribution(pool, [], game).reduce((sum, item) => sum + item.quantity, 0);
  const scheduled = selectedRoster.map(student => ({
    id: student.id,
    count: Object.hasOwn(drawCounts, student.id) ? drawCounts[student.id] : passes,
  }));
  const plannedDraws = scheduled.reduce((total, student) => total + student.count, 0);
  const canReachWinLimitEarly = scheduled.some(student => student.count > pool.maxWins);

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

  useEffect(() => {
    if (view !== 'history') return;
    let current = true;
    const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
    setActivityList(null);
    setHistoryError('');
    void rewardsApi.activities(query).then(items => {
      if (current) setActivityList(items);
    }).catch(error => {
      if (current) setHistoryError((error as Error).message);
    });
    return () => { current = false; };
  }, [view, filter, historyRevision]);

  function selectClass(id: string) {
    setClass(id);useEarned(false);
    setDrawCounts({});
    setParticipants(idsFor(students, id));
  }

  function moveStudent(index: number, offset: number) {
    const next = [...participantIds];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setParticipants(next);
  }

  async function start(source: Activity['source']) {
    await run(async () => {
      const config: Omit<StartActivity, 'id'> = {
        source, classId, useTickets, participantIds: scheduled.map(student => student.id), pool, game, date, name, reason, passes,
        drawCounts: Object.fromEntries(scheduled.map(student => [student.id, student.count])),
      };
      const key = JSON.stringify(config);
      if (createAttempt.current?.key !== key) createAttempt.current = { key, id: crypto.randomUUID() };
      const activity = await rewardsApi.create({ ...config, id: createAttempt.current.id });
      if (source === 'offline') {
        const blob = await rewardsApi.html(activity.id);
        downloadFile(activity.name + '-' + activity.date + '.html', blob);
        setNotice('已发起下载，请确认 HTML 已保存。');
      } else {
        await readDetail(activity.id);
        setStageOpen(true);
      }
      createAttempt.current = null;
      setStartSource(null);
    });
  }

  function requestStart(source: Activity['source']) {
    setError('');
    setStartSource(source);
  }

  function openPackage(existing?: Package) {
    setPackageDialog(existing
      ? { id: existing.id, revision: existing.revision, name: existing.name }
      : { id: crypto.randomUUID(), revision: 0, name: '' });
  }

  function selectManagedPackage(id: string) {
    const existing = packageChoices.find(item => item.id === id);
    setManagedPackageId(id);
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
    const hasDraws = Boolean(nextParticipant(activity, rounds)) && distribution(activity.pool, rounds, activity.game).length > 0;
    const endActivity = () => run(async () => {
      setDetail(await rewardsApi.end(activity.id));
      setStageOpen(false);
      setEndOpen(false);
      setHistoryRevision(revision => revision + 1);
      setNotice('本场抽奖已结束。');
    });
    const byStudent = new Map(activity.participants.map(student => [student.id, student]));
    return <div className="qr-workspace space-y-4" aria-busy={busy}>
      <div className="qr-actions">
        <GlassButton onClick={() => { setDetail(null); setStageOpen(false); setError(''); setNotice(''); }}>{view === 'history' ? '返回活动记录' : '返回新建抽奖'}</GlassButton>
        {stageOpen && <GlassButton disabled={busy} onClick={() => void run(() => readDetail(activity.id))}>重新读取</GlassButton>}
        {activity.source === 'online' && !activity.endedAt && !stageOpen && (
          activity.pending || hasDraws
            ? <GlassButton disabled={busy} onClick={() => setStageOpen(true)}>继续抽奖</GlassButton>
            : <GlassButton disabled={busy} onClick={() => void endActivity()}>结束抽奖</GlassButton>
        )}
        {activity.source === 'offline' && <GlassButton disabled={busy} onClick={() => void run(async () =>
          downloadFile(activity.name + '-' + activity.date + '.html', await rewardsApi.html(activity.id)))}>下载原 HTML</GlassButton>}
      </div>
      <div><h2 className="break-words text-xl font-bold">{activity.name}</h2>
        <p className="text-sm">{activity.className}　{activity.date}　{games[activity.game]}　{activityStatus(activity)}</p>
        {activity.reason && <p className="break-words text-sm">{activity.reason}</p>}
      </div>
      {error && <p role="alert" className="qr-message">{error}</p>}
      {notice && <p role="status" className="qr-message">{notice}</p>}
      {activity.source === 'online' && !activity.endedAt && stageOpen && <RewardStage key={activity.id} activity={activity} pool={activity.pool} rounds={rounds} pending={activity.pending} busy={busy}
        onEnd={() => {
          if (hasDraws) { setError(''); setEndOpen(true); }
          else void endActivity();
        }}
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
      {endOpen && <ResponsiveDialog title="提前结束抽奖？" busy={busy} onClose={() => setEndOpen(false)} footer={<>
        <GlassButton disabled={busy} onClick={() => setEndOpen(false)}>返回抽奖</GlassButton>
        <GlassButton variant="primary" disabled={busy} onClick={() => void endActivity()}>确认结束</GlassButton>
      </>}>
        <p className="text-sm">本场还有可抽轮次。结束后，本场抽奖记录和已发奖品仍可查询。</p>
        {error && <p role="alert" className="qr-message">{error}</p>}
      </ResponsiveDialog>}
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
        <p className="text-sm">每人最多中奖 {activity.pool.maxWins} 次　谢谢参与 {activity.pool.thanks} 份</p>
        <p className="text-sm">等级权重　{tiers.map(tier => tier.label + ' ' + activity.pool.weights[tier.id]).join('　')}</p>
        {activity.game === 'slot' && <p className="break-words text-sm">图案配对　{Object.entries(activity.pool.slotBindings).map(([symbol, prizeId]) =>
          slotSymbols[symbol] + ' → ' + activity.pool.prizes.find(prize => prize.id === prizeId)?.name).join('　') || '无'}</p>}
        <ul className="text-sm">{activity.pool.prizes.map(prize => <li className="break-words" key={prize.id}>{prize.name}　{prize.quantity} 份</li>)}</ul>
        <p className="text-sm">参与名单</p><ol className="text-sm">{activity.participants.map(student => <li key={student.id}>{student.number} {student.name}　可抽 {student.drawCount ?? activity.passes} 次</li>)}</ol>
      </details>
    </div>;
  }

  return <div className="qr-workspace space-y-4" aria-busy={busy}>
    <header className="qs-record-context qr-workspace-toolbar">
      <GlassButton variant="ghost" className="shrink-0" aria-label="返回课堂工具箱" title="返回课堂工具箱" onClick={onBackToToolbox}>
        <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
      </GlassButton>
      <GlassSegments label="课堂抽奖" value={view} options={views} onChange={next => {
        setView(next); setError(''); setNotice('');
      }} />
    </header>
    {error && !importOpen && <div role="alert" className="qr-message">{error}</div>}
    {notice && <div role="status" className="qr-message">{notice}</div>}
    {view === 'setup' && <>
      <section className="qr-box qr-start space-y-3">
        <div className="qr-start-fields">
          <label>班级<select className="qr-input" value={classId} onChange={event => selectClass(event.target.value)}>
            <option value="">选择班级</option>{activeClasses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>奖品套餐<select className="qr-input" aria-label="套用奖池套餐" disabled={busy} value={packageId} onChange={event => {
            const selected = packageChoices.find(item => item.id === event.target.value);
            setPackageId(event.target.value);
            setPool(selected ? structuredClone(selected.pool) : defaultPool());
          }}><option value="">空白奖池</option>{mathPresetOption}{packages.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>玩法<select className="qr-input" value={game} onChange={event => setGame(event.target.value as Game)}>
            {Object.entries(games).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          </select></label>
        </div>
        <div className="qr-start-footer">
          <p className="text-sm">{selectedRoster.length} 人参加　可抽 {available} 份
            {plannedDraws > 0 && available < plannedDraws && (
              <span className="block">计划最多抽 {plannedDraws} 次。{available ? '抽完即停。' : '请套用套餐或调整本场奖池。'}</span>
            )}
          </p>
          <div className="qr-actions">
            <GlassButton variant="primary" disabled={busy || !classId || !selectedRoster.length || !available} onClick={() => requestStart('online')}>在线开抽</GlassButton>
            <GlassButton disabled={busy || !classId || !selectedRoster.length || !available} onClick={() => requestStart('offline')}>下载离线 HTML</GlassButton>
          </div>
        </div>
      </section>
      <div className="qr-start-options">
        <div className="qr-box space-y-2"><strong>次数来源</strong><div className="qr-actions">
          <GlassButton variant={!useTickets?'primary':'secondary'} onClick={()=>selectClass(classId)}>老师指定</GlassButton>
          <GlassButton variant={useTickets?'primary':'secondary'} disabled={busy||!classId} onClick={()=>run(async()=>{
            const people=(await readGrowth(classId)).students.filter(p=>p.tickets>0)
            if(!people.length)throw Error('本班暂无可用机会，请先在课堂奖励中兑换。')
            useEarned(true);setParticipants(people.map(p=>p.id));setDrawCounts(Object.fromEntries(people.map(p=>[p.id,Math.min(20,p.tickets)])))
          })}>使用已兑换机会</GlassButton></div>
          <small>新增实物按本场份数首次入库。已有实物共用库存。离线包提前预留，请在导入后到奖品库存释放余量。</small></div>
        <details className="qr-box">
          <summary className="min-h-11 cursor-pointer py-2">调整本场奖池</summary>
          <PoolEditor pool={pool} catalogue={catalogue} onChange={setPool} showBindings={game === 'slot'} />
          <GlassButton disabled={busy} onClick={() => openPackage()}>{packageId ? '另存为新套餐' : '保存为新套餐'}</GlassButton>
        </details>
        <details className="qr-box"><summary className="min-h-11 cursor-pointer py-2">参与名单（{selectedRoster.length} 人，{plannedDraws} 次）</summary>
          <div className="qr-actions">
            <GlassButton aria-haspopup="dialog" onClick={() => setCountEditor({ title: '默认每人可抽次数', count: passes, canReset: false })}>
              默认每人 {passes} 次 <ChevronsUpDown size={16} aria-hidden="true" />
            </GlassButton>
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
          <div className="qr-roster">
            {[...selectedRoster,
              ...currentRoster.filter(student => !participantIds.includes(student.id))].map(student => {
                const index = participantIds.indexOf(student.id);
                return <div className="qr-list-row qr-roster-row" key={student.id}>
                  <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={index >= 0} onChange={event =>
                    setParticipants(event.target.checked ? [...participantIds, student.id] : participantIds.filter(id => id !== student.id))} />
                    <span>{index >= 0 ? (index + 1) + '. ' : ''}{student.studentNo} {student.name}</span></label>
                  {index >= 0 && <div className="qr-actions qr-roster-actions">
                    <GlassButton aria-haspopup="dialog" aria-label={student.studentNo + ' ' + student.name + ' 可抽次数：' + (drawCounts[student.id] ?? passes) + ' 次'}
                      onClick={() => setCountEditor({ studentId: student.id, title: student.studentNo + ' ' + student.name + ' 可抽次数',
                        count: drawCounts[student.id] ?? passes, canReset: Object.hasOwn(drawCounts, student.id) })}>
                      {drawCounts[student.id] ?? passes} 次 <ChevronsUpDown size={16} aria-hidden="true" />
                    </GlassButton>
                    <GlassButton disabled={index === 0} onClick={() => moveStudent(index, -1)}>上移</GlassButton>
                    <GlassButton disabled={index === participantIds.length - 1} onClick={() => moveStudent(index, 1)}>下移</GlassButton>
                  </div>}
                </div>;
              })}
          </div>
        </details>
        <details className="qr-box">
          <summary className="min-h-11 cursor-pointer py-2">活动信息</summary>
          <div className="qr-fields">
            <label>活动名称<input className="qr-input" maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
            <label>日期<input className="qr-input" type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
            <label>发奖原因（选填）<input className="qr-input" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
          </div>
        </details>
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
          <label className="text-sm font-semibold">奖品套餐
            <select className="qr-input" disabled={busy} value={managedPackageId} onChange={event => selectManagedPackage(event.target.value)}>
              <option value="">新建套餐</option>{mathPresetOption}{packages.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <div className="qr-actions">
            {managedPackage && <GlassButton disabled={busy} onClick={() => openPackage(managedPackage)}>更新原套餐</GlassButton>}
            <GlassButton disabled={busy} onClick={() => openPackage()}>{managedPackageId ? '另存为新套餐' : '保存为新套餐'}</GlassButton>
          </div>
        </div>
        <PoolEditor key={managedPackageId} pool={managedPool} catalogue={catalogue} onChange={setManagedPool} showWeights showBindings />
      </section>}
    </section>}
    {view === 'history' && <>
      <div className="qr-history-toolbar">
        <label>班级<select className="qr-input" value={filter.classId} onChange={event => setFilter({ ...filter, classId: event.target.value })}>
          <option value="">全部班级</option>{classes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>起始日期<input type="date" className="qr-input" value={filter.from} onChange={event => setFilter({ ...filter, from: event.target.value })} /></label>
        <label>结束日期<input type="date" className="qr-input" value={filter.to} onChange={event => setFilter({ ...filter, to: event.target.value })} /></label>
        <GlassButton containerClassName="qr-history-import" disabled={busy} onClick={() => { setError(''); setImportOpen(true); }}>导入离线结果</GlassButton>
      </div>
      {historyError ? <div role="alert" className="qr-actions">
        <p className="qr-message">{historyError}</p>
        <GlassButton onClick={() => setFilter(current => ({ ...current }))}>重试</GlassButton>
      </div> : !activityList ? <p role="status" className="text-sm">正在读取活动…</p>
        : !activityList.length && <p className="text-sm">暂无符合筛选条件的活动。</p>}
      <ul className="qr-activity-list">{activityList?.map(activity => <li key={activity.id}>
        <button type="button" className="qr-activity-row" disabled={busy} onClick={() => void run(() => readDetail(activity.id))}>
          <span><strong>{activity.name}</strong><small>{activity.className}　{activity.date}　{games[activity.game]}　{activityStatus(activity)}</small></span>
          <span aria-hidden="true">›</span>
        </button>
      </li>)}</ul>
    </>}
    {countEditor && <DrawCountDialog title={countEditor.title} initialCount={countEditor.count} canReset={countEditor.canReset}
      onClose={() => setCountEditor(null)} onApply={count => {
        const { studentId } = countEditor;
        if (studentId !== undefined) {
          setDrawCounts(current => {
            const next = { ...current };
            if (count === null) delete next[studentId];
            else next[studentId] = count;
            return next;
          });
        } else if (count !== null) setPasses(count);
        setCountEditor(null);
      }} />}
    {startSource && <ResponsiveDialog title={startSource === 'online' ? '确认在线开抽？' : '确认下载离线 HTML？'}
      busy={busy} onClose={() => { setStartSource(null); setError(''); }} footer={<>
        <GlassButton disabled={busy} onClick={() => { setStartSource(null); setError(''); }}>取消</GlassButton>
        <GlassButton variant="primary" disabled={busy} onClick={() => void start(startSource)}>
          {startSource === 'online' ? '确认开抽' : '确认下载'}
        </GlassButton>
      </>}>
      <p className="break-words text-sm font-semibold">{name}</p>
      <p className="text-sm">{activeClasses.find(item => item.id === classId)?.name}　{selectedRoster.length} 人</p>
      <p className="text-sm">本场最多抽 {plannedDraws} 次，每人最多中奖 {pool.maxWins} 次。</p>
      {canReachWinLimitEarly && <p className="text-sm">有学生的可抽次数高于中奖上限。该学生一旦抽中达到上限，就跳过剩余次数。</p>}
      <p className="text-sm">{startSource === 'online' ? '确认后将创建活动并打开抽奖舞台。' : '抽奖结束后，请导出 JSON 并在活动记录中导入。'}</p>
      {error && <p role="alert" className="qr-message">{error}</p>}
    </ResponsiveDialog>}
    {view === 'history' && importOpen && <ResponsiveDialog title="导入离线结果" wide busy={busy} onClose={() => setImportOpen(false)}>
      <p className="text-sm">选择离线抽奖页面导出的 JSON，核对后导入。</p>
      {error && <p role="alert" className="qr-message">{error}</p>}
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
        {(imported || (preview.rows.length > 0 && preview.rows.every(row => row.status === 'duplicate'))) && <p role="status" className="text-sm">本次新增 {preview.added} 笔。{preview.rows.some(row => row.status === 'invalid') ? '失败项未保存，请核对逐笔提示。' : ''}</p>}
        <ul className="space-y-2">{preview.rows.map((row, index) => <li key={row.id + ':' + index} className="qr-box break-words text-sm">
          <strong>{row.student}　{row.prize}　{row.outcome && outcomeLabel[row.outcome]}</strong>
          <p>{row.status === 'ready' ? (imported ? '已导入' : '可导入') : row.status === 'duplicate' ? '已存在' : row.message}</p>
          {row.status === 'invalid' && <p className="text-xs">记录 {row.id}</p>}
        </li>)}</ul>
        <div className="qr-actions">
          <GlassButton variant="primary" disabled={busy || imported || !preview.rows.some(row => row.status === 'ready')} onClick={() => void run(async () => {
            const result = await rewardsApi.import(file, true);
            setPreview(result);
            setImported(true);
            if (result.hasSavedRounds) {
              setHistoryRevision(revision => revision + 1);
            }
          })}>确认导入有效记录</GlassButton>
          {preview.hasSavedRounds &&
            <GlassButton disabled={busy} onClick={() => void run(async () => { await readDetail(preview.activityId); setImportOpen(false); })}>查看活动</GlassButton>}
        </div>
      </>}
    </ResponsiveDialog>}
    {packageDialog && <ResponsiveDialog title={packageDialog.revision ? '更新原套餐' : '保存为新套餐'} busy={busy} onClose={() => setPackageDialog(null)}>
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          const saved = await rewardsApi.savePackage({ ...packageDialog, pool: view === 'settings' ? managedPool : pool });
          setPackages(items => [...items.filter(item => item.id !== saved.id), saved]);
          if (view === 'settings') setManagedPackageId(saved.id);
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
