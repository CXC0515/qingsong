import { manualPoints, recoveryPlan, type ManualPoint } from '../../../src/domain/growth';
import { rewardStore } from '../../repositories/classroomRewardsRepository';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { GrowthView, GrowthRules, Receipt, Entry } from '../../../src/domain/growth';
import { getClassroomLayout } from '../../repositories/classroomRepository';
import { listStudents, listClasses } from '../../repositories/rosterRepository';
import { idSchema, nameSchema } from '../../schemas/classroomRewards';
import { listRecordProjects } from '../classroom/classroomTaskService';
import { changeReward } from '../classroom/classroomRewardsService';
import { policyFor, hiddenProjects, current, db, ensure, now, post, owner, type Season } from './ledger';
import { setProduct, adjust, gifts, saveGift, closeKit } from './inventory';

const integer = z.number().int().min(0).max(99999);
const ascending = (count: number) =>
  z
    .array(integer)
    .length(count)
    .refine((a) => a.every((v, i) => !i || a[i - 1] < v));
const rulesSchema = z.object({
  deductions: z.array(integer.positive().max(999)).length(5).optional(),
  quick: z.array(integer.positive().max(999)).length(2).optional(),
  levels: ascending(7).refine((a) => a[0] === 0),
  costs: ascending(3).refine((a) => a[0] > 0),
});
const command = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('water'),
    ids: z.array(idSchema).min(1).max(500),
    amount: integer.positive(),
    reason: nameSchema,
  }),
  z.object({
    type: z.literal('grant'),
    ids: z.array(idSchema).min(1).max(500),
    id: idSchema,
    amount: integer.positive().max(20),
    reason: z.string().trim().max(120),
  }),
  z.object({ type: z.literal('deduct'), student: idSchema, amount: integer.positive().max(999) }),
  z.object({ type: z.literal('undoBatch'), batch: idSchema, head: idSchema }),
  z.object({ type: z.literal('restore'), cutoff: z.iso.datetime(), student: idSchema.optional(), head: idSchema }),
  z.object({ type: z.literal('revert'), operation: idSchema, head: idSchema }),
  z.object({ type: z.literal('undo'), id: idSchema }),
  z.object({ type: z.literal('settings'), rules: rulesSchema }),
  z.object({
    type: z.literal('policy'),
    scope: z.enum(['shared', 'class', 'inherit']),
    policy: z.object({
      enabled: z.boolean(),
      items: z.record(
        idSchema,
        z.object({ every: integer.positive(), points: integer.positive(), active: z.boolean() }),
      ),
    }),
  }),
  z.object({
    type: z.literal('product'),
    id: idSchema.optional(),
    name: nameSchema,
    kind: z.enum(['ticket', 'physical', 'voucher']),
    price: integer,
    exclusive: z.boolean(),
    drawable: z.boolean(),
    amount: integer,
  }),
  z.object({ type: z.literal('archive'), id: idSchema, archived: z.boolean() }),

  z.object({
    type: z.literal('stock'),
    id: idSchema,
    amount: z.number().int().min(-99999).max(99999),
    expected: integer,
  }),
  z.object({
    type: z.literal('exchange'),
    student: idSchema,
    id: idSchema,
    price: integer.positive(),
    immediate: z.boolean(),
    name: nameSchema,
  }),
  z.object({ type: z.literal('receive'), ids: z.array(idSchema).min(1).max(500), draw: z.boolean() }),
  z.object({ type: z.literal('close'), id: idSchema }),
]);
export const writeSchema = z.object({
  classId: idSchema,
  operationId: idSchema,
  season: idSchema,
  revision: integer,
  command,
});
function roster(s: Season) {
  const accounts = db.prepare(`SELECT student,balance,total FROM growth_accounts WHERE season=?`).all(s.id) as {
    student: string;
    balance: number;
    total: number;
  }[];
  const tickets = db
    .prepare(
      `SELECT student,count(*) n FROM growth_orders o JOIN growth_seasons s ON o.season=s.id
    WHERE s.owner=? AND s.classId=? AND s.snapshot IS NULL AND o.kind='ticket' AND o.held IS NULL AND o.used IS NULL GROUP BY student`,
    )
    .all(owner(), s.classId) as { student: string; n: number }[];
  const students = listStudents(s.classId)
    .filter((p) => p.enrollmentStatus === 'active')
    .map((p) => {
      const a = accounts.find((a) => a.student === p.studentId);
      return {
        id: p.studentId,
        name: p.name,
        number: p.studentNo,
        total: a?.total ?? 0,
        balance: a?.balance ?? 0,
        tickets: tickets.find((t) => t.student === p.studentId)?.n ?? 0,
      };
    });
  students.sort((a, b) => a.number.localeCompare(b.number, 'zh-CN', { numeric: true }));
  return { students, layout: getClassroomLayout(s.classId)! };
}
function receipts(s: Season): Receipt[] {
  const orders = db
    .prepare(
      `SELECT o.*, (s.snapshot IS NOT NULL AND o.kind!='physical' AND o.used IS NULL) expired FROM growth_orders o JOIN growth_seasons s ON o.season=s.id
    WHERE s.owner=? AND s.classId=? ORDER BY o.rowid DESC`,
    )
    .all(owner(), s.classId) as Receipt[];
  const wins = db
    .prepare(
      `SELECT r.round_id id,EXISTS(SELECT 1 FROM expired_rewards WHERE id=r.round_id) expired,r.student_id student,a.id activity,
    coalesce(json_extract(t.snapshot_json,'$.drawnAt'),r.admitted_at) created,
    json_extract(t.snapshot_json,'$.prize.id') prize,json_extract(t.snapshot_json,'$.prize.name') name,
    json_extract(t.snapshot_json,'$.prize.kind') kind,0 price,NULL held,'' season,
    CASE WHEN r.state='redeemed' THEN (
      SELECT e.occurred_at FROM classroom_reward_events e WHERE e.reward_id=r.round_id AND e.action='redeem'
      ORDER BY e.rowid DESC LIMIT 1
    ) END used,
    (SELECT e.id FROM classroom_reward_events e WHERE e.reward_id=r.round_id ORDER BY e.rowid DESC LIMIT 1) last
    FROM classroom_rewards r JOIN classroom_reward_rounds t ON r.round_id=t.id
    JOIN classroom_reward_activities a ON t.activity_id=a.id
    WHERE a.owner_id=? AND a.class_id=? AND r.state!='revoked'`,
    )
    .all(owner(), s.classId) as Receipt[];
  return [...orders, ...wins].sort((a, b) => b.created.localeCompare(a.created));
}
export function activeClass(classId: string) {
  ensure(
    listClasses().some((c) => c.id === classId && c.status === 'active'),
    '请选择在用班级',
  );
}
export function readGrowth(classId: string, archive?: string, projection = false): GrowthView {
  return db.transaction(() => {
    if (!archive) activeClass(classId);
    const s = archive
      ? (db
          .prepare('SELECT * FROM growth_seasons WHERE owner=? AND classId=? AND id=? AND snapshot IS NOT NULL')
          .get(owner(), classId, archive) as Season)
      : current(classId);
    ensure(s, '学期不存在');
    if (projection)
      return {
        season: s.id,
        name: s.name,
        revision: s.revision,
        rules: JSON.parse(s.config),
        entries: [],
        projects: [],
        gifts: [],
        orders: [],
        history: [],
        offline: [],
        ...(s.snapshot
          ? { students: JSON.parse(s.snapshot).students, layout: JSON.parse(s.snapshot).layout }
          : roster(s)),
      };
    const history = db
      .prepare(
        'SELECT id,name FROM growth_seasons WHERE owner=? AND classId=? AND snapshot IS NOT NULL ORDER BY rowid DESC',
      )
      .all(owner(), classId);
    const trees = (
      db
        .prepare(
          'SELECT id,classId,name,config,snapshot FROM growth_seasons WHERE owner=? AND snapshot IS NOT NULL ORDER BY rowid',
        )
        .all(owner()) as (Season & { snapshot: string })[]
    ).flatMap((row) => {
      const snap = JSON.parse(row.snapshot);
      const levels = JSON.parse(row.config).levels as number[];
      return (snap.students as GrowthView['students']).map((p) => ({
        season: row.id,
        cls: row.classId,
        student: p.id,
        name: row.name,
        total: p.total,
        stage: Math.max(0, levels.filter((x) => p.total >= x).length - 1),
      }));
    });
    const entries = db.prepare('SELECT * FROM growth_ledger WHERE season=? ORDER BY rowid DESC').all(s.id) as Entry[];
    const offline = db
      .prepare(
        `SELECT a.id,json_extract(a.snapshot_json,'$.name') name FROM classroom_reward_activities a
      JOIN growth_draws d ON a.id=d.activity WHERE a.owner_id=? AND a.class_id=? AND a.kit_id IS NOT NULL
      AND json_extract(a.snapshot_json,'$.endedAt') IS NULL`,
      )
      .all(owner(), classId);
    return {
      season: s.id,
      name: s.name,
      revision: s.revision,
      rules: JSON.parse(s.config),
      history,
      trees,
      versions: (
        db.prepare('SELECT * FROM growth_rule_versions WHERE season=? ORDER BY rowid').all(s.id) as {
          created: string;
          config: string;
          position: number;
        }[]
      ).map((r) => ({ ...r, config: JSON.parse(r.config) })),
      departures: db
        .prepare('SELECT * FROM growth_departures WHERE season=? ORDER BY rowid')
        .all(s.id) as GrowthView['departures'],
      entries,
      ...(s.snapshot ? JSON.parse(s.snapshot) : { ...roster(s), orders: receipts(s) }),
      projects: archive ? [] : listRecordProjects(),
      policy: policyFor(classId) ?? policyFor('') ?? { enabled: false, items: {} },
      shared: policyFor('') ?? { enabled: false, items: {} },
      independent: !!policyFor(classId),
      hidden: hiddenProjects(),
      gifts: archive ? [] : gifts(classId),
      offline,
    };
  })();
}
export function writeGrowth(input: z.infer<typeof writeSchema>) {
  return db
    .transaction(() => {
      const { classId, operationId, command: c } = input;
      const request = JSON.stringify(input);
      const previous = db
        .prepare('SELECT request FROM growth_operations WHERE owner=? AND id=?')
        .get(owner(), operationId) as { request: string };
      if (previous) {
        ensure(previous.request === request, '操作编号重复，请重新发起');
        return;
      }
      activeClass(classId);
      const s = current(classId);
      ensure(s.id === input.season && s.revision === input.revision, '学期或规则已变化，请刷新');
      const config: GrowthRules = JSON.parse(s.config);
      const update = () =>
        db
          .prepare('UPDATE growth_seasons SET config=?,revision=revision+1 WHERE id=?')
          .run(JSON.stringify(config), s.id);
      const pupil = (id: string) => {
        ensure(
          db
            .prepare("SELECT 1 FROM class_memberships WHERE class_id=? AND student_id=? AND status='active'")
            .get(classId, id),
          '学生名单已变化',
        );
      };
      switch (c.type) {
        case 'water': {
          const time = now();
          for (const id of new Set(c.ids)) {
            pupil(id);
            post(s.id, id, 'water', operationId, c.reason, c.amount, c.amount, operationId, time);
          }
          break;
        }
        case 'deduct':
          pupil(c.student);
          post(s.id, c.student, 'manualDebit', operationId, '教师扣分', -c.amount);
          break;
        case 'undo':
        case 'undoBatch':
        case 'restore':
        case 'revert': {
          const entries = db
            .prepare('SELECT * FROM growth_ledger WHERE season=? ORDER BY rowid DESC')
            .all(s.id) as Entry[];
          if (c.type !== 'undo') ensure(entries[0]?.id === c.head, '积分已变化');
          const time = now();
          const active = new Set(roster(s).students.map((p) => p.id));
          let targets: ManualPoint[];
          if (c.type === 'restore') {
            const cutoff = Date.parse(c.cutoff);
            ensure(cutoff <= Date.now(), '恢复时间不能晚于现在');
            if (c.student) pupil(c.student);
            targets = recoveryPlan(entries, cutoff, c.student ? new Set([c.student]) : active);
          } else {
            const points = manualPoints(entries);
            if (c.type === 'undo') {
              const point = points.get(c.id);
              ensure(point?.active, '记录不存在或已经撤销');
              targets = [point];
            } else if (c.type === 'undoBatch') {
              targets = [...points.values()].filter(
                (p) =>
                  p.active &&
                  p.original.source === 'water' &&
                  p.original.ref === c.batch &&
                  active.has(p.original.student),
              );
            } else {
              const rows = entries.filter(
                (e) => e.operation === c.operation && ['restore', 'restoreDebit'].includes(e.source),
              );
              const ids = new Set(rows.map((e) => e.id));
              targets = [...points.values()].filter((p) => ids.has(p.last.id));
              ensure(targets.length === rows.length, '恢复后相关记录已更改，无法整批撤销');
            }
          }
          ensure(targets.length, '没有可操作的记录');
          const kind = c.type === 'undoBatch' ? 'undo' : c.type;
          const checked = new Set<string>();
          for (const { original, last } of targets) {
            if (!checked.has(original.student)) pupil(original.student);
            checked.add(original.student);
            const source = kind + (original.source === 'manualDebit' ? 'Debit' : '');
            const label = kind === 'undo' ? '撤销' + original.label : kind === 'restore' ? '积分恢复' : '撤销积分恢复';
            post(s.id, original.student, source, last.id, label, -last.amount, -last.amount, operationId, time);
          }
          break;
        }
        case 'policy': {
          if (c.scope === 'inherit')
            db.prepare('DELETE FROM growth_policies WHERE owner=? AND scope=?').run(owner(), classId);
          else
            db.prepare('INSERT OR REPLACE INTO growth_policies VALUES(?,?,?)').run(
              owner(),
              c.scope === 'shared' ? '' : classId,
              JSON.stringify(c.policy),
            );
          db.prepare('UPDATE growth_seasons SET revision=revision+1 WHERE owner=? AND snapshot IS NULL').run(owner());
          break;
        }
        case 'settings':
          ensure(
            !gifts(classId).some((g) => g.price && g.price < c.rules.costs[0]),
            '有奖品低于普通档门槛，请先调整价格',
          );
          Object.assign(config, c.rules);
          update();
          break;
        case 'product': {
          const item = gifts(classId).find((g) => g.id === c.id);
          ensure(!c.id || (item && !item.archived && item.kind === c.kind), '奖品状态已变化');
          ensure(!c.price || c.price >= config.costs[0], '兑换积分不能低于普通档门槛');
          const id = c.id ?? randomUUID();
          if (c.kind === 'ticket')
            ensure(c.id === 'ticket' && c.price > 0 && !c.drawable && !c.exclusive, '抽奖机会须保留兑换价格');
          else {
            const old = rewardStore.catalogue().find((g) => g.id === id);
            saveGift(
              { id, name: c.name, kind: c.kind, tier: old?.tier ?? 'common' },
              c.exclusive ? classId : '',
              !item && c.kind === 'physical' ? c.amount : 0,
            );
          }
          setProduct(id, c.price, c.drawable, false);
          db.prepare('UPDATE growth_seasons SET revision=revision+1 WHERE owner=? AND snapshot IS NULL').run(owner());
          break;
        }
        case 'archive': {
          const item = gifts(classId).find((g) => g.id === c.id);
          ensure(item && item.kind !== 'ticket', '抽奖机会不能归档');
          setProduct(item.id, item.price, item.drawable, c.archived);
          db.prepare('UPDATE growth_seasons SET revision=revision+1 WHERE owner=? AND snapshot IS NULL').run(owner());
          break;
        }
        case 'stock': {
          const item = gifts(classId).find((g) => g.id === c.id);
          ensure(
            item && !item.archived && item.kind === 'physical' && item.stock === c.expected && c.amount,
            '库存已变化，请刷新后核对',
          );
          adjust(c.id, c.amount, c.amount > 0 ? '入库' : '出库');
          break;
        }
        case 'grant': {
          const item = gifts(classId).find((g) => g.id === c.id);
          ensure(item && !item.archived, '奖品已变化，未发放，请刷新库存');
          const ids = [...new Set(c.ids)];
          ids.forEach(pupil);
          if (item.kind === 'physical') adjust(item.id, -ids.length * c.amount, '教师发放 ' + operationId);
          const insert = db.prepare(
            'INSERT INTO growth_orders(id,season,student,prize,name,kind,price,created,grantReason) VALUES(?,?,?,?,?,?,0,?,?)',
          );
          const date = now();
          for (const id of ids)
            for (let i = 0; i < c.amount; i++)
              insert.run(randomUUID(), s.id, id, item.id, item.name, item.kind, date, c.reason);
          break;
        }
        case 'exchange': {
          pupil(c.student);
          const gift = gifts(classId).find((g) => g.id === c.id);
          ensure(
            gift && gift.name === c.name && !gift.archived && gift.price >= config.costs[0] && gift.price === c.price,
            '奖品或价格已变化',
          );
          const account = db
            .prepare('SELECT balance FROM growth_accounts WHERE season=? AND student=?')
            .get(s.id, c.student) as { balance: number };
          ensure(account?.balance >= c.price, '可用积分不足');
          if (gift.kind === 'physical') adjust(c.id, -1, '积分兑换 ' + operationId);
          post(s.id, c.student, 'exchange', operationId, '兑换' + gift.name, -c.price);
          db.prepare(
            'INSERT INTO growth_orders(id,season,student,prize,name,kind,price,created,used) VALUES(?,?,?,?,?,?,?,?,?)',
          ).run(
            randomUUID(),
            s.id,
            c.student,
            c.id,
            gift.name,
            gift.kind,
            c.price,
            now(),
            c.immediate && gift.kind === 'physical' ? now() : null,
          );
          break;
        }
        case 'receive': {
          const all = receipts(s);
          for (const id of new Set(c.ids)) {
            const item = all.find((o) => o.id === id && !!o.activity === c.draw);
            ensure(item && !item.expired && !item.used && item.kind !== 'ticket', '奖品状态已变化');
            if (item.activity) changeReward(item.id, randomUUID(), 'redeem', '', item.last ?? null);
            else db.prepare('UPDATE growth_orders SET used=? WHERE id=?').run(now(), id);
          }
          break;
        }
        case 'close':
          closeKit(c.id, classId);
          break;
      }
      db.prepare('INSERT INTO growth_operations VALUES(?,?,?,?)').run(owner(), operationId, request, now());
    })
    .immediate();
}
