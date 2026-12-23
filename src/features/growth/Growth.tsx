import { Replay, Timeline } from './History';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClassroomViews, GrowthSelect } from './Controls';
import { GlassSegments } from '../../components/glass/Glass';
import { ArrowLeft, Settings2 } from 'lucide-react';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton } from '../../components/glass/Glass';
import { caps, stageOf, stages, type Gift, type GrowthView } from '../../domain/growth';
import type { SchoolClass } from '../../domain/types';
import { mutateGrowth, readGrowth, type Command, type Mutation } from '../../services/growthApi';
import { Cone, Forest, Personal } from './Trees';
import { Settings } from './Settings';
import './growth.css';

const tabs: Record<number, string> = { 0: '奖品兑换', 2: '奖品库存', 3: '奖品记录', 4: '积分明细' };
type Dialog = 'water' | 'exchange' | 'confirm' | 'add' | 'stock' | 'undo' | 'close' | 'receive';
interface Props {
  classes: SchoolClass[];
  initialClassId: string;
  student?: string;
  fromSeats?: boolean;
  detail?: boolean;
  inline?: boolean;
  changed?: () => void;
  seats: (cls: string, id?: string) => void;
  back: () => void;
  draw: (id: string) => void;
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
  const [sheet, setSheet] = useState(false);
  const [list, setList] = useState(false),
    [replay, showReplay] = useState(false);
  const [tab, page] = useState(student && (!fromSeats || detail) && cls === initialClassId && !archive ? 1 : 0),
    [selected, select] = useState(cls === initialClassId ? student || '' : ''),
    [dialog, open] = useState<Dialog>();
  const [giftKind, kind] = useState('physical');
  const [gift, setGift] = useState<Gift>(),
    [tier, setTier] = useState(-1),
    [amount, setAmount] = useState(1);
  const [ids, setIds] = useState<string[]>([]),
    [query, filter] = useState(''),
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
      if (!dialog && !busy && !project && !readonly && tab !== 5 && !retry) void load();
    };
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [dialog, busy, project, tab, retry]);
  useEffect(() => {
    if (!project) return;
    const timer = setInterval(() => load(true), 3000);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) projecting(false);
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
      note(
        {
          water: '浇灌成功',
          exchange: '兑换成功',
          receive: '已办理',
          undo: '已撤销',
          settings: '规则已更新',
          close: '已释放剩余预留',
          add: '已添加奖品',
          stock: '库存已更新',
        }[c.type],
      );
      await load();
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
    document.querySelector('.qs-main')?.scrollTo(0, 0);
    filter('');
    note('');
    setPending(false);
  };
  const water = () => {
    setIds([p.id]);
    setAmount(1);
    open('water');
  };
  const exchange = (i: number) => {
    setTier(i);
    open('exchange');
  };
  const matching = (text: string) => text.includes(query.trim());
  const price = (g: Gift) => v.rules.costs[v.rules.offers[g.id]];
  const pick = (id: string) => {
    select(id);
    if (window.matchMedia('(max-width:1050px)').matches) setSheet(true);
    else if (selected === id) go(1);
  };
  const receipts = v.orders.filter(
    (o) =>
      (tab !== 1 || o.student === p?.id) && (!pending || (!o.used && !o.expired)) && matching(name(o.student) + o.name),
  );
  const receive = (ids: string[], draw: boolean) => {
    setConfirm({ type: 'receive', ids, draw });
    open('receive');
  };
  const search = (
    <input type="search" placeholder="姓名或奖品" value={query} onChange={(e) => filter(e.target.value)} />
  );
  const records = (
    <div className="gro-box gro-pad gro-stack">
      <div className="gro-line">
        <strong>{tab === 1 ? '我的收获' : '奖品记录'}</strong>
        {tab !== 1 && search}
        <label>
          <input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} /> 仅待办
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
                发放当前筛选的{draw ? '抽奖' : '兑换'}实物 {list.length} 件
              </button>
            )
          );
        })}
      {!receipts.length && <small>暂无奖品记录</small>}
      {receipts.map((o) => (
        <div className="gro-line gro-record" key={o.id}>
          <span>
            {name(o.student)}　{o.name}
            <small>
              {o.activity ? '抽奖获得' : '兑换 ' + o.price + ' 分'}　{new Date(o.created).toLocaleString('zh-CN')}
            </small>
          </span>
          {o.expired ? (
            <small>已失效</small>
          ) : o.used ? (
            <small>{o.kind === 'physical' ? '已领' : '已用'}</small>
          ) : o.kind === 'ticket' ? (
            <small>{o.held ? '已预留' : '可用'}</small>
          ) : readonly ? (
            <small>待办理</small>
          ) : (
            <button onClick={() => receive([o.id], !!o.activity)}>{o.kind === 'physical' ? '领取' : '核销'}</button>
          )}
        </div>
      ))}
    </div>
  );
  const entries = v.entries.filter((e) => (tab !== 1 || p?.id === e.student) && matching(name(e.student) + e.label));
  const logs = (
    <div className="gro-box gro-pad gro-stack">
      <div className="gro-line">
        <strong>积分明细</strong>
        {tab !== 1 && <input placeholder="姓名或原因" value={query} onChange={(e) => filter(e.target.value)} />}
      </div>
      {!entries.length && <small>本学期暂无积分记录</small>}
      {entries.map((e) => (
        <div key={e.id} className="gro-line gro-record">
          <span>
            {name(e.student)}　{e.label}
            <small>{new Date(e.created).toLocaleString('zh-CN')}</small>
          </span>
          <b>
            {e.amount > 0 ? '+' : ''}
            {e.amount}
          </b>
          {!readonly && e.source === 'water' && !v.entries.some((r) => r.source === 'undo' && r.ref === e.id) && (
            <button
              onClick={() => {
                setConfirm({ type: 'undo', id: e.id });
                open('undo');
              }}
            >
              撤销
            </button>
          )}
        </div>
      ))}
    </div>
  );
  const personal = p && <Personal view={v} p={p} exchange={exchange} readonly={readonly} water={water} />;
  const sideContent = p && (
    <>
      {' '}
      {personal}
      {!readonly &&
        v.gifts
          .filter((g) => price(g) && price(g) <= p.balance && (g.kind !== 'physical' || g.stock > 0))
          .map((g) => (
            <GlassButton
              key={g.id}
              onClick={() => {
                setGift(g);
                open('confirm');
              }}
            >
              {g.name}　{price(g)} 分
            </GlassButton>
          ))}
      <GlassButton
        onClick={() => {
          setSheet(false);
          go(1);
        }}
      >
        查看个人成长
      </GlassButton>
      {v.entries
        .filter((e) => e.student === p.id)
        .slice(0, 3)
        .map((e) => (
          <div className="gro-line" key={e.id}>
            {e.label}
            <b>
              {e.amount > 0 ? '+' : ''}
              {e.amount}
            </b>
          </div>
        ))}
    </>
  );
  const titles = {
    water: '直接浇灌',
    add: '添加奖品',
    stock: '管理库存',
    exchange: '选择奖励',
    confirm: '确认兑换',
    undo: '撤销浇灌',
    close: '关闭离线工具包',
    receive: '确认办理',
  };
  return (
    <>
      {!inline && (
        <div className="gro-toolbar">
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
              <button className="gro-return" onClick={() => go(0)}>
                <ArrowLeft size={16} />
                返回松林
              </button>
            ) : (
              <GlassSegments<string>
                label="课堂奖励"
                value={String(tab)}
                options={(readonly ? [0, 3, 4] : [0, 2, 3, 4]).map((i) => ({ value: String(i), label: tabs[i] }))}
                onChange={(n) => go(Number(n))}
              />
            )}
          </div>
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
              <GlassButton onClick={() => showReplay(true)}>成长回放</GlassButton>
            </div>
          )}
        </div>
      )}
      {readonly && <p>历史学期，仅供查看</p>}
      {!dialog && alert}
      {message && (
        <div role="status" className="gro-notice">
          {message}
        </div>
      )}
      {!p && tab < 2 && <p>班级暂无在读学生，请先添加学生。</p>}
      {p && tab === 0 && (
        <>
          {replay && (
            <ResponsiveDialog title="成长回放" onClose={() => showReplay(false)}>
              <div className="growth">
                <Replay v={v} />
              </div>
            </ResponsiveDialog>
          )}
          {sheet && (
            <ResponsiveDialog title="个人成长" onClose={() => setSheet(false)}>
              <div className="growth gro-stack">
                {message && <span role="status">{message}</span>}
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
                          setIds(v.students.map((s) => s.id));
                          setAmount(1);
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
          <div className="gro-line">
            <GrowthSelect aria-label="选择学生" value={p.id} onChange={(e) => select(e.target.value)}>
              {v.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.number}　{s.name}
                </option>
              ))}
            </GrowthSelect>

            {!readonly && <button onClick={() => draw(cls)}>课堂抽奖</button>}
          </div>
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
          <div className="gro-line">
            <strong>奖品库存</strong>
            {search}
            <button className="gro-primary" onClick={() => open('add')}>
              添加奖品
            </button>
          </div>
          {v.gifts
            .filter((g) => matching(g.name))
            .map((g) => (
              <div className="gro-line gro-record" key={g.id}>
                {price(g) && <Cone tier={v.rules.offers[g.id]} />}
                <span>
                  {g.name}
                  <small>
                    {g.scope ? '本班专属' : '跨班共享'}　{price(g) ? price(g) + ' 分' : '未设兑换'}{' '}
                  </small>
                </span>
                {g.kind === 'physical' ? (
                  <span>
                    可兑 {g.stock}　 本班待领 {v.orders.filter((o) => o.prize === g.id && !o.used).length}
                  </span>
                ) : (
                  <small>电子权益</small>
                )}
                {g.kind !== 'ticket' && (
                  <button
                    onClick={() => {
                      setGift(g);
                      open('stock');
                    }}
                  >
                    管理
                  </button>
                )}
              </div>
            ))}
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
      {tab === 5 && (
        <>
          <Settings key={v.revision} v={v} save={save} />
          <div className="gro-line">当前学期　{v.name}</div>
        </>
      )}
      {project && spotlight && p?.id === spotlight && (
        <ResponsiveDialog title="个人成长" onClose={() => focusPupil('')}>
          <div className="growth gro-stack">
            <Personal privateView view={v} p={p} exchange={exchange} readonly={readonly} water={water} />
            {message && <span role="status">{message}</span>}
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
            <button onClick={() => projecting(false)}>退出投屏</button>
            {error && <span>连接中断，正在重试</span>}
          </div>,
          document.body,
        )}
      {dialog && (
        <ResponsiveDialog title={titles[dialog]} busy={busy} onClose={() => open(undefined)}>
          <div className="growth gro-stack">
            {alert}
            <form
              className="gro-stack"
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const value = (k: string) => String(data.get(k) ?? '');
                const exclusive = data.has('exclusive');
                if (dialog === 'add')
                  save({
                    type: 'add',
                    name: value('name'),
                    amount: +value('amount'),
                    kind: value('kind') === 'voucher' ? 'voucher' : 'physical',
                    tier: +value('tier'),
                    exclusive,
                  });
                if (dialog === 'stock') save({ type: 'stock', id: gift.id, amount: +value('amount'), exclusive });
                if (dialog === 'water') save({ type: 'water', ids, amount, reason: value('reason') });
                if (dialog === 'confirm')
                  save({
                    type: 'exchange',
                    student: p.id,
                    id: gift.id,
                    price: price(gift),
                    immediate: data.has('immediate'),
                    name: gift.name,
                  });
                if (confirm && ['undo', 'receive', 'close'].includes(dialog)) save(confirm);
              }}
            >
              {dialog === 'water' && (
                <>
                  <div className="gro-line">
                    {ids.length === 1 ? name(ids[0]) : '已选 ' + ids.length + ' 人'}
                    <button
                      type="button"
                      onClick={() => setIds(ids.length === v.students.length ? [] : v.students.map((s) => s.id))}
                    >
                      {ids.length === v.students.length ? '清空' : '全选'}
                    </button>
                  </div>
                  <details>
                    <summary>选择学生</summary>
                    <div className="gro-columns">
                      {v.students.map((s) => (
                        <label key={s.id}>
                          <input
                            type="checkbox"
                            checked={ids.includes(s.id)}
                            onChange={(e) =>
                              setIds(e.target.checked ? [...ids, s.id] : ids.filter((id) => id !== s.id))
                            }
                          />{' '}
                          {s.number} {s.name}
                        </label>
                      ))}
                    </div>
                  </details>
                  <div className="gro-line">
                    {[1, 2, 5].map((x) => (
                      <button type="button" key={x} onClick={() => setAmount(x)}>
                        +{x}
                      </button>
                    ))}
                    <label>
                      每人{' '}
                      <input
                        type="number"
                        required
                        min={1}
                        value={amount}
                        onChange={(e) => setAmount(+e.target.value)}
                      />{' '}
                      分
                    </label>
                  </div>
                  <input name="reason" required maxLength={120} aria-label="浇灌原因" defaultValue="教师浇灌" />
                  {!project && ids.length === 1 && ids[0] === p.id && (
                    <p>
                      可用 {p.balance} → {p.balance + amount} 分　{stages[stageOf(v.rules, p.total + amount)]}
                    </p>
                  )}
                </>
              )}
              {dialog === 'exchange' && (
                <>
                  <strong>
                    {p.name}
                    {!project && <>　可用 {p.balance} 分</>}
                  </strong>
                  <div className="gro-line">
                    {caps.map((a, i) => (
                      <button
                        type="button"
                        aria-pressed={tier === i}
                        key={i}
                        onClick={() => setTier(tier === i ? -1 : i)}
                      >
                        {a} {v.rules.costs[i]} 分
                      </button>
                    ))}
                  </div>
                  {v.gifts
                    .filter((g) => price(g) && (tier === -1 || v.rules.offers[g.id] === tier))
                    .map((g) => (
                      <div key={g.id} className="gro-line">
                        <Cone tier={v.rules.offers[g.id]} />
                        <span>
                          {g.name}　{price(g)} 分
                        </span>
                        <button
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
                        </button>
                      </div>
                    ))}
                  {!v.gifts.some((g) => price(g) && (tier < 0 || tier === v.rules.offers[g.id])) && (
                    <p>本档暂无奖品，请在成长设置中关联奖品。</p>
                  )}
                </>
              )}
              {dialog === 'confirm' && (
                <>
                  <strong>
                    {p.name}　{gift.name}
                  </strong>
                  {project ? (
                    <p>兑换需要 {price(gift)} 分</p>
                  ) : (
                    <p>
                      可用积分 {p.balance} → {p.balance - price(gift)}　累计 {p.total} 分不变
                    </p>
                  )}
                  {gift.kind === 'physical' && (
                    <label>
                      <input type="checkbox" name="immediate" /> 当场领取（未勾选则预留一件）
                    </label>
                  )}
                </>
              )}
              {dialog === 'undo' && <p>撤销后积分可能为负，后续积分会自动抵扣。已发奖品保留。</p>}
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
              {(dialog === 'add' || dialog === 'stock') && (
                <>
                  {dialog === 'add' ? (
                    <>
                      <input name="name" required maxLength={120} placeholder="奖品名称" />
                      <GrowthSelect
                        aria-label="奖品类型"
                        value={giftKind}
                        onChange={(e) => kind(e.target.value)}
                        name="kind"
                      >
                        <option value="physical">实物</option>
                        <option value="voucher">奖券</option>
                      </GrowthSelect>
                      <GrowthSelect aria-label="兑换档位" name="tier">
                        {caps.map((cap, i) => (
                          <option value={i} key={i}>
                            {cap}松果　{v.rules.costs[i]} 分
                          </option>
                        ))}
                      </GrowthSelect>
                    </>
                  ) : (
                    <strong>{gift.name}</strong>
                  )}
                  {(dialog === 'add' ? giftKind === 'physical' : gift.kind === 'physical') && (
                    <label>
                      {dialog === 'add' ? '实物入库数量' : '可兑 ' + gift.stock + ' 件，增减数量'}{' '}
                      <input
                        type="number"
                        name="amount"
                        min={dialog === 'add' ? 0 : -gift.stock}
                        defaultValue={0}
                        required
                      />
                    </label>
                  )}
                  <label>
                    <input type="checkbox" defaultChecked={dialog === 'stock' && !!gift.scope} name="exclusive" />{' '}
                    仅限本班使用
                  </label>
                </>
              )}
              {dialog !== 'exchange' && (
                <GlassButton
                  type="submit"
                  variant="primary"
                  disabled={busy || !!retry || (dialog === 'water' && !ids.length)}
                  className="gro-primary"
                >
                  {busy ? '保存中…' : '确认' + (dialog === 'water' ? '浇灌' : dialog === 'confirm' ? '兑换' : '保存')}
                </GlassButton>
              )}
            </form>
          </div>
        </ResponsiveDialog>
      )}
    </>
  );
}
