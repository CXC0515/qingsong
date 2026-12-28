import { Products, ProductDialog } from './Products';
import { type ReactNode } from 'react';
import { GroupAward } from './GroupAward';
import { Timeline } from './History';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GrowthSelect } from './Controls';
import { GlassSegments } from '../../components/glass/Glass';
import { ArrowLeft, Settings2 } from 'lucide-react';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton } from '../../components/glass/Glass';
import {
  affectsGrowth,
  beijingDay,
  manualPoints,
  recoveryPlan,
  type Entry,
  caps,
  tierOf,
  type Gift,
  type GrowthView,
} from '../../domain/growth';
import type { SchoolClass } from '../../domain/types';
import { mutateGrowth, readGrowth, type Command, type Mutation } from '../../services/growthApi';
import { Cone, Forest, Personal } from './Trees';
import { Settings } from './Settings';
import './growth.css';

function grouped<T>(
  rows: T[],
  group: string,
  key: (row: T) => string,
  label: (row: T) => string,
  render: (row: T) => ReactNode,
) {
  if (group === 'time') return rows.map(render);
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(row);
  }
  return Array.from(groups, ([id, list]) => (
    <details key={id} className="gro-grouped">
      <summary>
        {label(list[0])}　{list.length} 笔
      </summary>
      <div className="gro-stack">{list.map(render)}</div>
    </details>
  ));
}
const tabs: Record<number, string> = { 0: '奖品兑换', 2: '奖品管理', 3: '奖品记录', 4: '积分明细' };
type Dialog = 'grant' | 'water' | 'exchange' | 'confirm' | 'product' | 'archive' | 'stock' | 'close' | 'receive';
interface Props {
  classes: SchoolClass[];
  initialClassId: string;
  student?: string;
  fromSeats?: boolean;
  detail?: boolean;
  inline?: boolean;
  manage?: boolean;
  changed?: () => void;
  seats: (cls: string, id?: string) => void;
  back: () => void;
  draw: (id: string, pupil: string) => void;
}
export default function Growth(props: Props) {
  useEffect(() => {
    if (!props.inline) document.querySelector('.qs-main')?.scrollTo(0, 0);
  }, []);
  const classes = props.classes.filter((c) => c.status === 'active');
  const cls = classes.find((c) => c.id === props.initialClassId)?.id || classes[0]?.id || '';
  const [archive, history] = useState('');
  return (
    <div className="growth">
      {cls ? (
        <Workspace key={cls + archive} {...props} cls={cls} archive={archive} history={history} />
      ) : (
        <>
          <GlassButton onClick={props.back}>返回</GlassButton>
          <p>请先在班级管理中创建班级。</p>
        </>
      )}
    </div>
  );
}
function Workspace({
  cls,
  archive,
  history,
  student,
  detail,
  inline,
  manage,
  changed,
  fromSeats,
  seats,
  back,
  initialClassId,
  draw,
}: Props & {
  cls: string;
  archive: string;
  history: (id: string) => void;
}) {
  const [v, show] = useState<GrowthView>(),
    [error, fail] = useState(''),
    [message, note] = useState('');
  const [panel, setPanel] = useState<'details' | 'restore'>();
  const [shortcut, setShortcut] = useState<Command>();
  const [sheet, setSheet] = useState(false);
  const [list, setList] = useState(false);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => note(''), 5500);
    return () => clearTimeout(timer);
  }, [message]);
  const [tab, page] = useState(
      manage ? 2 : student && (!fromSeats || detail) && cls === initialClassId && !archive ? 1 : 0,
    ),
    [selected, select] = useState(cls === initialClassId ? student || '' : ''),
    [dialog, open] = useState<Dialog>();
  const [group, groupBy] = useState('time'),
    [source, bySource] = useState('all');
  const [gift, setGift] = useState<Gift>(),
    [tier, setTier] = useState(-1);
  const [query, filter] = useState(''),
    [pending, setPending] = useState(false);
  const [spotlight, focusPupil] = useState('');
  const [project, projecting] = useState(false),
    [busy, working] = useState(false),
    [retry, setRetry] = useState<Mutation>();
  const [confirm, setConfirm] = useState<Command>();
  const lock = useRef(false),
    seq = useRef(0);
  useEffect(() => {
    const guard = (e: Event) => {
      if (busy || retry || (tab === 5 && !window.confirm('切换班级将离开成长设置，是否继续？'))) e.preventDefault();
    };
    window.addEventListener('qs-before-class-change', guard);
    return () => window.removeEventListener('qs-before-class-change', guard);
  }, [busy, retry, tab]);
  const readonly = !!archive;
  async function load(light = false) {
    const n = ++seq.current;
    try {
      const data = await readGrowth(cls, archive, light);
      if (n === seq.current) {
        show((prev) =>
          light && prev ? { ...prev, students: data.students, layout: data.layout, rules: data.rules } : data,
        );
        fail('');
        return data;
      }
    } catch {
      if (n === seq.current) fail('读取失败，请重新加载成长记录。');
    }
  }
  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, []);
  useEffect(() => {
    const focus = () => {
      if (!dialog && !panel && !busy && !project && !readonly && tab !== 5 && !retry) void load();
    };
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [dialog, panel, busy, project, tab, retry]);
  useEffect(() => {
    if (!project) return;
    const timer = setInterval(() => {
      if (!lock.current) void load(true);
    }, 3000);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        focusPupil('');
        projecting(false);
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      clearInterval(timer);
      void load();
      window.removeEventListener('keydown', key);
    };
  }, [project]);
  async function save(c: Command, request?: Mutation) {
    if (!v || readonly || lock.current || (retry && !request)) return;
    const mutation = request ?? {
      classId: cls,
      revision: v.revision,
      season: v.season,
      command: c,
      operationId: crypto.randomUUID(),
    };
    lock.current = true;
    working(true);
    fail('');
    note('');
    try {
      const err = await mutateGrowth(mutation);
      setRetry(undefined);
      if (err) {
        fail(err);
        return;
      }
      open(undefined);
      if (c.type === 'restore') {
        setPanel(undefined);
        groupBy('time');
        bySource('all');
        filter('');
      }
      setShortcut(undefined);
      note(
        {
          water: c.type === 'water' ? '已为 ' + c.ids.length + ' 人浇灌 ' + c.amount + ' 分' : '浇灌成功',
          deduct: '已扣分',
          undoBatch: '已撤回整批浇灌',
          restore: '已恢复手动积分',
          revert: '已撤销积分恢复',
          grant: '已发放',
          exchange: '兑换成功',
          receive: '已办理',
          undo: '已撤销',
          settings: '规则已更新',
          close: '已释放剩余预留',
          product: '奖品已保存',
          archive: c.type === 'archive' && c.archived ? '已归档' : '已恢复',
          policy: '积分规则已保存',
          stock: '库存已更新',
        }[c.type],
      );
      const data = await load();
      if (data && (c.type === 'water' || c.type === 'deduct')) {
        const row = data.entries.find(
          (e) => e.ref === mutation.operationId && (e.source === 'water' || e.source === 'manualDebit'),
        );
        if (row)
          setShortcut(
            c.type === 'water' && c.ids.length > 1
              ? { type: 'undoBatch', batch: mutation.operationId, head: data.entries[0].id }
              : { type: 'undo', id: row.id },
          );
      }
      changed?.();
    } catch {
      setRetry(mutation);
      fail('网络中断，尚未确认保存结果。请用原操作重试。');
    } finally {
      working(false);
      lock.current = false;
    }
  }
  const alert = error && (
    <div role="alert" className="gro-error">
      {error}{' '}
      {retry ? (
        <button onClick={() => save(retry.command, retry)}>重试原操作</button>
      ) : (
        <button
          onClick={() => {
            open(undefined);
            void load();
          }}
        >
          刷新
        </button>
      )}
    </div>
  );
  if (!v)
    return (
      <>
        <GlassButton onClick={back}>返回</GlassButton>
        {alert || '正在读取成长记录…'}
        {archive && <button onClick={() => history('')}>回到本学期</button>}
      </>
    );
  const p = v.students.find((s) => s.id === selected) ?? v.students[0];
  const name = (id: string) =>
    v.students.find((s) => s.id === id)?.name ?? v.departures?.find((d) => d.student === id)?.name ?? '已离班学生';
  const go = (n: number) => {
    page(n);
    groupBy('time');
    bySource('all');
    document.querySelector('.qs-main')?.scrollTo(0, 0);
    filter('');
    note('');
    setPending(false);
  };
  const blocked = busy || !!retry;
  const move =
    !inline && v.students.length > 1
      ? (delta: number) => {
          if (lock.current || blocked || dialog || panel || project) return;
          const index = v.students.indexOf(p);
          select(v.students[(index + delta + v.students.length) % v.students.length].id);
          note('');
        }
      : undefined;
  const water = (amount: number) =>
    amount < 0
      ? save({ type: 'deduct', student: p.id, amount: -amount })
      : save({ type: 'water', ids: [p.id], amount, reason: '教师浇灌' });
  const toast = message && (
    <div className="gro-notice" role="status">
      {message}
      {shortcut && (
        <GlassButton variant="ghost" disabled={blocked} onClick={() => save(shortcut)}>
          撤销
        </GlassButton>
      )}
    </div>
  );
  const exchange = (i: number) => {
    setTier(i);
    open('exchange');
  };
  const matching = (text: string) => text.includes(query.trim());
  const price = (g: Gift) => (g.archived || g.price < v.rules.costs[0] ? 0 : g.price);
  const pick = (id: string) => {
    if (lock.current || blocked) return;
    note('');
    select(id);
    if (window.matchMedia('(max-width:1050px)').matches) setSheet(true);
    else if (selected === id) go(1);
  };
  const receipts = v.orders.filter(
    (o) =>
      (tab !== 1 || o.student === p?.id) &&
      (!pending || (!o.used && !o.expired && o.kind !== 'ticket')) &&
      matching(name(o.student) + o.name),
  );
  const receive = (ids: string[], draw: boolean) => {
    setConfirm({ type: 'receive', ids, draw });
    open('receive');
  };
  const search = (
    <input type="search" placeholder="姓名或奖品" value={query} onChange={(e) => filter(e.target.value)} />
  );
  const date = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' });
  const records = (
    <div className="gro-box gro-pad gro-stack">
      <div className="gro-line">
        <strong>{tab === 1 ? '我的收获' : '奖品记录'}</strong>
        {tab !== 1 && (
          <>
            <GlassSegments
              label="奖品分组"
              value={group}
              options={[
                { value: 'time', label: '按时间' },
                { value: 'student', label: '按学生' },
                { value: 'gift', label: '按奖品' },
              ]}
              onChange={groupBy}
            />
            {search}
          </>
        )}
        <label>
          <input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} /> 仅待兑奖
        </label>
      </div>
      {tab === 3 &&
        !readonly &&
        [false, true].map((draw) => {
          const list = receipts.filter((o) => !o.used && o.kind === 'physical' && !!o.activity === draw);
          return (
            list.length > 1 && (
              <button
                key={String(draw)}
                onClick={() =>
                  receive(
                    list.map((o) => o.id),
                    draw,
                  )
                }
              >
                确认领取当前筛选的{draw ? '中奖' : '兑换及发放'}实物 {list.length} 件
              </button>
            )
          );
        })}
      {!receipts.length && <small>暂无奖品记录</small>}
      {grouped(
        receipts,
        group,
        (o) => (group === 'student' ? o.student : o.prize),
        (o) => (group === 'student' ? name(o.student) : o.name),
        (o) => (
          <div className="gro-line gro-record" key={o.id}>
            <span>
              {name(o.student)}　{o.name}
              <small>
                {o.activity ? '中奖' : o.grantReason != null ? '教师发放' : '兑换 ' + o.price + ' 分'}　
                {date(o.created)}
                {o.grantReason && <small>{o.grantReason}</small>}
                {o.used && (
                  <small>
                    {o.kind === 'physical' ? '领取' : o.kind === 'ticket' ? '使用' : '核销'}　{date(o.used)}
                  </small>
                )}
              </small>
            </span>
            {o.expired ? (
              <small>已失效</small>
            ) : o.used ? (
              <small>{o.kind === 'physical' ? '已领' : '已用'}</small>
            ) : o.kind === 'ticket' ? (
              o.held ? (
                <small>已预留</small>
              ) : readonly || !v.students.some((s) => s.id === o.student) ? (
                <small>已封存</small>
              ) : (
                <GlassButton variant="primary" onClick={() => draw(cls, o.student)}>
                  去抽奖
                </GlassButton>
              )
            ) : readonly ? (
              <small>待办理</small>
            ) : (
              <GlassButton onClick={() => receive([o.id], !!o.activity)}>
                {o.kind === 'physical' ? '领取' : '核销'}
              </GlassButton>
            )}
          </div>
        ),
      )}
    </div>
  );
  const individual = tab === 1 || panel === 'details';
  const ledger = tab === 4 || individual ? v.entries : [];
  const points = manualPoints(ledger);
  const active = new Set(v.students.map((s) => s.id));
  const category = (e: Entry) =>
    e.source === 'manualDebit'
      ? 'deduct'
      : e.source.startsWith('undo') || e.source.startsWith('revert')
        ? 'undo'
        : e.source.startsWith('restore')
          ? 'restore'
          : ['exchange', 'water'].includes(e.source)
            ? e.source
            : e.amount < 0
              ? 'undo'
              : 'class';
  const entries = ledger.filter((e) =>
    individual
      ? e.student === p?.id
      : (source === 'all' || category(e) === source) && matching(name(e.student) + e.label),
  );
  const head = v.entries[0]?.id;
  const row = (e: Entry) => {
    const point = points.get(e.id);
    const order = e.source === 'exchange' ? v.orders.find((o) => o.id === e.ref) : undefined;
    const classroom = category(e) === 'class' || e.source === 'retract';
    return (
      <div key={e.id} className="gro-line gro-record">
        <span>
          {name(e.student)}　{e.label}
          <small>{date(e.created)}</small>
          {(order || classroom) && (
            <details>
              <summary>查看来源</summary>
              {order ? (
                <>
                  奖品兑换　{order.name}　
                  {order.used ? '已办理' : order.kind === 'physical' ? '待领取' : order.expired ? '已过期' : '未使用'}
                </>
              ) : (
                <>课堂记录　{e.label}</>
              )}
              <small>记录编号 {e.ref}</small>
            </details>
          )}
        </span>
        <b>
          {e.amount > 0 ? '+' : ''}
          {e.amount}
        </b>
        {point && !point.active ? (
          <small>已撤销</small>
        ) : point && !readonly && active.has(e.student) ? (
          <button disabled={blocked} onClick={() => save({ type: 'undo', id: e.id })}>
            撤销
          </button>
        ) : null}
      </div>
    );
  };
  const batches = new Map<string, Entry[]>();
  const keyOf = (e: Entry) =>
    e.source === 'water'
      ? 'water:' + e.ref
      : e.source.startsWith('restore') && e.operation
        ? 'restore:' + e.operation
        : '';
  const tails = new Set([...points.values()].map((p) => p.last.id));
  if (!individual && group === 'time' && !query.trim())
    for (const e of ledger) {
      const key = keyOf(e);
      if (!key) continue;
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key)!.push(e);
    }
  const seen = new Set<string>();
  const event = (e: Entry) => {
    const key = keyOf(e),
      all = batches.get(key);
    if (!all || (all.length === 1 && e.source === 'water')) return row(e);
    if (seen.has(key)) return null;
    seen.add(key);
    const batch = e.source === 'water';
    const count = batch
      ? all.filter((x) => points.get(x.id)?.active && active.has(x.student)).length
      : new Set(all.map((x) => x.student)).size;
    const can = batch ? count > 0 : all.every((x) => tails.has(x.id) && active.has(x.student));
    const action = batch ? '撤回整批' : '撤销恢复';
    return (
      <div key={key} className="gro-ledger-group">
        <div className="gro-line">
          <strong>
            {batch ? '批量浇灌 ' + all.length + ' 人，每人 +' + e.amount + ' 分' : '积分恢复 ' + count + ' 人'}
          </strong>
          {!readonly && can && (
            <button
              disabled={blocked}
              onClick={() => {
                if (
                  window.confirm(
                    batch
                      ? '撤回本批仍有效的 ' + count + ' 人的浇灌？已离班学生不受影响。'
                      : '撤销本次恢复，涉及 ' + count + ' 人？',
                  )
                )
                  save(
                    batch
                      ? { type: 'undoBatch', batch: e.ref, head }
                      : { type: 'revert', operation: e.operation!, head },
                  );
              }}
            >
              {action}
            </button>
          )}
        </div>
        <small>
          {date(e.created)}　{batch ? e.label + '　可撤回 ' + count + ' 人' : can ? '' : '已撤销或记录已变化'}
        </small>
        <details className="gro-ledger-group">
          <summary>查看学生明细</summary>
          {all.map(row)}
        </details>
      </div>
    );
  };
  const logs = (
    <div className="gro-box gro-pad gro-stack">
      <div className="gro-line">
        {panel !== 'details' && <strong>积分明细</strong>}
        {!individual && (
          <>
            {!readonly && <GlassButton onClick={() => setPanel('restore')}>积分恢复</GlassButton>}
            <GlassSegments
              label="积分分组"
              value={group}
              options={[
                { value: 'time', label: '按时间' },
                { value: 'student', label: '按学生' },
              ]}
              onChange={groupBy}
            />
            <GrowthSelect aria-label="积分来源" value={source} onChange={(e) => bySource(e.target.value)}>
              <option value="all">全部来源</option>
              <option value="class">课堂记录</option>
              <option value="deduct">手动扣分</option>
              <option value="restore">积分恢复</option>
              <option value="water">手动浇灌</option>
              <option value="exchange">奖品兑换</option>
              <option value="undo">撤销</option>
            </GrowthSelect>
          </>
        )}
        {!individual && <input placeholder="姓名或原因" value={query} onChange={(e) => filter(e.target.value)} />}
      </div>
      {!entries.length && <small>本学期暂无积分记录</small>}
      {grouped(
        entries,
        individual ? 'time' : group,
        (e) => e.student,
        (e) => name(e.student),
        event,
      )}
    </div>
  );
  const controls = {
    move,
    blocked,
    details: () => {
      note('');
      setPanel('details');
    },
  };
  const personal = p && <Personal {...controls} view={v} p={p} exchange={exchange} readonly={readonly} water={water} />;
  const sideContent = p && (
    <Personal
      {...controls}
      view={v}
      p={p}
      exchange={exchange}
      readonly={readonly}
      water={water}
      onGrowth={() => {
        setSheet(false);
        go(1);
      }}
    />
  );
  const titles = {
    exchange: '选择奖励',
    confirm: '确认兑换',
    close: '关闭离线工具包',
    receive: '确认办理',
  };
  return (
    <>
      {!inline && !manage && (
        <div className={tab === 1 || tab === 5 ? 'gro-toolbar gro-individual' : 'gro-toolbar'}>
          <div className="gro-line gro-head">
            <GlassButton onClick={() => (fromSeats ? seats(cls, selected || undefined) : back())}>
              <ArrowLeft size={16} /> {fromSeats ? '座位图' : student ? '学生画像' : '工具箱'}
            </GlassButton>
            {v.history.length > 0 && (
              <GrowthSelect aria-label="选择学期" value={archive} onChange={(e) => history(e.target.value)}>
                <option value="">{readonly ? '回到本学期' : v.name}</option>
                {v.history.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}（历史）
                  </option>
                ))}
              </GrowthSelect>
            )}
            {!readonly && (
              <GlassButton aria-label="成长设置" aria-pressed={tab === 5} onClick={() => go(tab === 5 ? 0 : 5)}>
                <Settings2 size={18} />
              </GlassButton>
            )}
          </div>
          <div className="gro-navigation">
            {tab === 1 || tab === 5 ? (
              <GlassButton onClick={() => go(0)}>
                <ArrowLeft size={16} />
                返回松林
              </GlassButton>
            ) : (
              <GlassSegments<string>
                label="课堂奖励"
                value={String(tab)}
                options={(readonly ? [0, 3, 4] : [0, 2, 3, 4]).map((i) => ({ value: String(i), label: tabs[i] }))}
                onChange={(n) => go(Number(n))}
              />
            )}
          </div>
          {p && tab === 1 && (
            <GrowthSelect
              disabled={blocked}
              aria-label="选择学生"
              value={p.id}
              onChange={(e) => {
                note('');
                select(e.target.value);
              }}
            >
              {v.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.number}　{s.name}
                </option>
              ))}
            </GrowthSelect>
          )}
          {p && tab === 0 && (
            <div className="gro-line gro-modes">
              <GlassSegments<string>
                label="选人方式"
                value={list ? 'list' : 'forest'}
                options={[
                  { value: 'forest', label: '松林' },
                  { value: 'list', label: '名册' },
                ]}
                onChange={(k) => setList(k === 'list')}
              />
            </div>
          )}
        </div>
      )}
      {readonly && <p>历史学期，仅供查看</p>}
      {!dialog && alert}
      {!panel && !sheet && !spotlight && !dialog && toast}
      {!p && tab < 2 && <p>班级暂无在读学生，请先添加学生。</p>}
      {p && tab === 0 && (
        <>
          {sheet && (
            <ResponsiveDialog title="个人成长" onClose={() => setSheet(false)}>
              <div className="growth gro-stack">
                {!panel && toast}
                {!dialog && alert}
                {sideContent}
              </div>
            </ResponsiveDialog>
          )}
          <div className="gro-pair">
            {list ? (
              <div className="gro-box gro-pad gro-stack">
                {search}
                <div className="cal-roster">
                  {v.students
                    .filter((s) => matching(s.number + s.name))
                    .map((s) => (
                      <button key={s.id} aria-pressed={p.id === s.id} onClick={() => pick(s.id)}>
                        {s.number}　{s.name}　{s.balance} 分
                      </button>
                    ))}
                </div>
              </div>
            ) : (
              <>
                <Forest
                  view={v}
                  selected={p.id}
                  pick={pick}
                  project={false}
                  batch={
                    readonly
                      ? undefined
                      : () => {
                          open('water');
                        }
                  }
                  present={() => projecting(true)}
                />
              </>
            )}
            <div className="gro-sidebar gro-stack">{!sheet && sideContent}</div>
          </div>
        </>
      )}
      {inline && p && personal}
      {!inline && p && tab === 1 && (
        <>
          <div className="gro-personal">
            {personal}
            <div className="gro-stack">
              <Timeline overview={!readonly} v={v} id={p.id} />
              {records}
              {logs}
            </div>
          </div>
        </>
      )}
      {tab === 2 && (
        <div className="gro-box gro-pad gro-stack">
          <Products
            v={v}
            action={(mode, g) => {
              setGift(g);
              open(mode);
            }}
          />
          {v.offline.map((o) => (
            <div className="gro-line" key={o.id}>
              离线抽奖　{o.name}
              <button
                onClick={() => {
                  setConfirm({ type: 'close', id: o.id });
                  open('close');
                }}
              >
                结束并释放预留
              </button>
            </div>
          ))}
        </div>
      )}
      {tab === 3 && records}
      {tab === 4 && logs}
      {panel === 'details' && p && (
        <ResponsiveDialog title={p.name + '的积分明细'} busy={busy} onClose={() => setPanel(undefined)}>
          <div className="growth gro-stack">
            {alert}
            {toast}
            <strong>
              可用 {p.balance} 分　累计 {p.total} 分
            </strong>
            {logs}
          </div>
        </ResponsiveDialog>
      )}
      {panel === 'restore' && (
        <Recovery v={v} busy={busy} blocked={blocked} save={save} alert={alert} close={() => setPanel(undefined)} />
      )}
      {tab === 5 && (
        <>
          <Settings v={v} busy={busy} save={save} />
        </>
      )}
      {project && spotlight && p?.id === spotlight && (
        <ResponsiveDialog title="个人成长" onClose={() => focusPupil('')}>
          <div className="growth gro-stack">
            <Personal privateView view={v} p={p} exchange={exchange} readonly={readonly} water={water} />
            {toast}
            {!dialog && alert}
          </div>
        </ResponsiveDialog>
      )}
      {project &&
        createPortal(
          <div className="growth gro-project">
            <Forest
              view={v}
              interactive
              pick={(id) => {
                select(id);
                focusPupil(id);
                note('');
              }}
              selected={spotlight}
              project
            />
            <button
              onClick={() => {
                focusPupil('');
                projecting(false);
              }}
            >
              退出投屏
            </button>
            {error && <span>连接中断，正在重试</span>}
          </div>,
          document.body,
        )}
      {dialog === 'archive' || dialog === 'stock' || dialog === 'product' ? (
        <ProductDialog
          g={gift}
          v={v}
          mode={dialog}
          save={save}
          busy={busy}
          close={() => open(undefined)}
          alert={alert}
        />
      ) : dialog === 'water' || dialog === 'grant' ? (
        <GroupAward
          view={v}
          gift={dialog === 'grant' ? gift : undefined}
          save={save}
          busy={busy}
          blocked={!!retry}
          alert={alert}
          close={() => open(undefined)}
        />
      ) : (
        dialog && (
          <ResponsiveDialog title={titles[dialog]} busy={busy} onClose={() => open(undefined)}>
            <div className="growth gro-stack">
              {alert}
              <form
                className="gro-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  if (dialog === 'confirm')
                    save({
                      type: 'exchange',
                      student: p.id,
                      id: gift.id,
                      price: price(gift),
                      immediate: data.has('immediate'),
                      name: gift.name,
                    });
                  if (confirm && ['receive', 'close'].includes(dialog)) save(confirm);
                }}
              >
                {dialog === 'exchange' && (
                  <>
                    <strong>
                      {p.name}
                      {!project && <>　可用 {p.balance} 分</>}
                    </strong>
                    <div className="gro-line gro-tiers">
                      {caps.map((a, i) => (
                        <GlassButton
                          variant={tier === i ? 'primary' : 'secondary'}
                          type="button"
                          aria-pressed={tier === i}
                          key={i}
                          onClick={() => setTier(tier === i ? -1 : i)}
                        >
                          {a} {v.rules.costs[i]} 分
                        </GlassButton>
                      ))}
                    </div>
                    {v.gifts
                      .filter((g) => price(g) && (tier === -1 || tierOf(v.rules, g.price) === tier))
                      .map((g) => (
                        <div key={g.id} className="gro-line gro-choice">
                          <Cone tier={tierOf(v.rules, g.price)} />
                          <span>
                            {g.name}　{price(g)} 分
                          </span>
                          <GlassButton
                            variant="primary"
                            type="button"
                            disabled={price(g) > p.balance || (g.kind === 'physical' && !g.stock)}
                            onClick={() => {
                              setGift(g);
                              open('confirm');
                            }}
                          >
                            {g.kind === 'physical' && !g.stock
                              ? '缺货'
                              : price(g) > p.balance
                                ? project
                                  ? '积分不足'
                                  : '差 ' + (price(g) - p.balance) + ' 分'
                                : '选择'}
                          </GlassButton>
                        </div>
                      ))}
                    {!v.gifts.some((g) => price(g) && (tier < 0 || tier === tierOf(v.rules, g.price))) && (
                      <p>本档暂无可兑换奖品。</p>
                    )}
                  </>
                )}
                {dialog === 'confirm' && (
                  <div className="gro-check">
                    <div className="gro-line">
                      <strong>{p.name}</strong>
                      <strong>{gift.name} × 1</strong>
                    </div>
                    <div className="gro-line">
                      <span>扣除 {price(gift)} 分</span>
                      {!project && (
                        <b>
                          可用 {p.balance} → {p.balance - price(gift)} 分
                        </b>
                      )}
                    </div>
                    {gift.kind === 'physical' && (
                      <label>
                        <input type="checkbox" name="immediate" /> 当场领取
                      </label>
                    )}
                  </div>
                )}
                {dialog === 'close' && <p>请确认已导入全部抽奖结果。关闭后释放剩余库存和机会，无法再导入新记录。</p>}
                {dialog === 'receive' &&
                  confirm?.type === 'receive' &&
                  v.orders
                    .filter((o) => confirm.ids.includes(o.id) && !!o.activity === confirm.draw)
                    .map((o) => (
                      <p key={o.id}>
                        {name(o.student)}　{o.name}　{o.kind === 'physical' ? '确认已领取' : '确认已核销'}
                      </p>
                    ))}
                {dialog !== 'exchange' && (
                  <div className="gro-actions">
                    {dialog === 'confirm' && <GlassButton onClick={() => open(undefined)}>取消</GlassButton>}
                    <GlassButton type="submit" variant="primary" disabled={busy || !!retry} className="gro-primary">
                      {busy ? '保存中…' : '确认' + (dialog === 'confirm' ? '兑换' : '保存')}
                    </GlassButton>
                  </div>
                )}
              </form>
            </div>
          </ResponsiveDialog>
        )
      )}
    </>
  );
}

function Recovery({
  v,
  busy,
  blocked,
  save,
  alert,
  close,
}: {
  v: GrowthView;
  busy: boolean;
  blocked: boolean;
  save: (c: Command) => void;
  alert: ReactNode;
  close: () => void;
}) {
  const [day, setDay] = useState(() => beijingDay());
  const [time, setTime] = useState('00:00');
  const [student, setStudent] = useState('');
  const cutoff = Date.parse(day + 'T' + time + '+08:00');
  const valid = Number.isFinite(cutoff) && cutoff <= Date.now();
  const pupils = v.students.filter((p) => !student || student === p.id);
  const ids = new Set(pupils.map((p) => p.id));
  const plan = valid ? recoveryPlan(v.entries, cutoff, ids) : [];
  const rows = new Map(
    pupils.map((p) => [p.id, { p, initial: p.balance, balance: p.balance, total: p.total, changed: false }]),
  );
  for (const e of v.entries) {
    const row = rows.get(e.student);
    if (row && Date.parse(e.created) >= cutoff) row.initial -= e.amount;
  }
  for (const { last } of plan) {
    const row = rows.get(last.student)!;
    row.changed = true;
    row.balance -= last.amount;
    if (affectsGrowth(last)) row.total -= last.amount;
  }
  const affected = [...rows.values()].filter((r) => r.changed).length;
  const orders = v.orders.filter((o) => ids.has(o.student) && Date.parse(o.created) >= cutoff);
  return (
    <ResponsiveDialog
      title="积分恢复"
      busy={busy}
      onClose={close}
      footer={
        <GlassButton
          variant="primary"
          disabled={blocked || !plan.length}
          onClick={() => {
            if (window.confirm('确认恢复 ' + affected + ' 人的手动积分？涉及 ' + plan.length + ' 笔记录。'))
              save({
                type: 'restore',
                cutoff: new Date(cutoff).toISOString(),
                student: student || undefined,
                head: v.entries[0].id,
              });
          }}
        >
          确认恢复
        </GlassButton>
      }
    >
      <div className="growth gro-stack">
        {alert}
        <div className="gro-line">
          <strong>恢复范围</strong>
          <GrowthSelect aria-label="恢复范围" value={student} onChange={(e) => setStudent(e.target.value)}>
            <option value="">全班在读学生</option>
            {v.students.map((p) => (
              <option key={p.id} value={p.id}>
                {p.number}　{p.name}
              </option>
            ))}
          </GrowthSelect>
        </div>
        <strong>每日存档（北京时间）</strong>
        <div className="gro-line">
          <input
            type="date"
            aria-label="存档日期"
            min={v.entries.length ? beijingDay(Date.parse(v.entries[v.entries.length - 1].created)) : beijingDay()}
            max={beijingDay()}
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
          <input type="time" aria-label="恢复时间" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        {!valid ? (
          <p role="alert">请选择不晚于现在的日期和时间。</p>
        ) : (
          <>
            <p>只恢复所选时刻起的手动浇灌、扣分及相关更正。保留课堂记录、奖品和抽奖次数。</p>
            {!!orders.length && <strong>此后有 {orders.length} 笔奖品记录，请另行核对。</strong>}
            <strong>
              影响 {affected} 人，共 {plan.length} 笔
            </strong>
            <div className="gro-restore-row">
              <span>学生</span>
              <span>当时</span>
              <span>当前</span>
              <span>恢复后</span>
              {[...rows.values()].map(({ p, initial, balance, total, changed }) => (
                <div className="contents" key={p.id}>
                  <span>
                    {p.number} {p.name}
                    {total !== p.total && (
                      <small>
                        累计 {p.total} → {total}
                      </small>
                    )}
                  </span>
                  <span>{initial}</span>
                  <span>{p.balance}</span>
                  <span>{changed ? <b>{balance}</b> : balance}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}
