import { randomUUID } from 'node:crypto';
import type { Activity, CataloguePrize, Pending, Round } from '../../../src/domain/classroomRewards';
import type { Gift } from '../../../src/domain/growth';
import { rewardStore } from '../../repositories/classroomRewardsRepository';
import { db, ensure, owner, now } from './ledger';

export function gifts(classId: string): Gift[] {
  const rows = db
    .prepare(
      `SELECT c.id, json_extract(c.prize_json,'$.name') name,
    json_extract(c.prize_json,'$.kind') kind,coalesce(i.scope,'') scope,coalesce(i.stock,0) stock, coalesce(p.price,0) price, coalesce(p.drawable,1) drawable,coalesce(p.archived,0) archived
    FROM classroom_reward_catalogue c LEFT JOIN growth_inventory i ON i.owner=c.owner_id AND i.prize=c.id
    LEFT JOIN growth_products p ON p.owner=c.owner_id AND p.prize=c.id WHERE c.owner_id=? AND (i.scope IS NULL OR i.scope='' OR i.scope=?) ORDER BY c.rowid`,
    )
    .all(owner(), classId) as Gift[];
  const ticket = db.prepare("SELECT price FROM growth_products WHERE owner=? AND prize='ticket'").get(owner()) as
    | { price: number }
    | undefined;
  return [
    ...rows.map((g) => ({ ...g, drawable: !!g.drawable, archived: !!g.archived })),
    {
      id: 'ticket',
      kind: 'ticket',
      name: '抽奖机会',
      scope: '',
      stock: 0,
      price: ticket?.price ?? 5,
      drawable: false,
      archived: false,
    },
  ];
}
export function setProduct(id: string, price: number, drawable: boolean, archived: boolean) {
  db.prepare(
    'INSERT INTO growth_products VALUES(?,?,?,?,?) ON CONFLICT(owner,prize) DO UPDATE SET price=excluded.price, drawable=excluded.drawable,archived=excluded.archived',
  ).run(owner(), id, price, +drawable, +archived);
}
export function adjust(prize: string, delta: number, reason: string) {
  const updated = db
    .prepare('UPDATE growth_inventory SET stock=stock+? WHERE owner=? AND prize=? AND stock+?>=0')
    .run(delta, owner(), prize, delta);
  ensure(updated.changes, '可兑库存不足，请先在课堂奖励中核对库存');
  db.prepare('INSERT INTO growth_stock_events VALUES(?,?,?,?,?,?)').run(
    randomUUID(),
    owner(),
    prize,
    delta,
    reason,
    now(),
  );
}
export function saveGift(item: CataloguePrize, scope?: string, initial = 0) {
  ensure(item.id !== 'ticket' && item.id !== 'thanks', '商品编号保留');
  const existing = rewardStore.catalogue().find((p) => p.id === item.id);
  ensure(!existing || existing.kind === item.kind, '已有商品不能更改类型，请新建奖品');
  rewardStore.saveCatalogue(item);
  db.prepare('INSERT OR IGNORE INTO growth_inventory VALUES(?,?,?,0)').run(owner(), item.id, scope ?? '');
  if (scope !== undefined)
    db.prepare('UPDATE growth_inventory SET scope=? WHERE owner=? AND prize=?').run(scope, owner(), item.id);
  if (initial) adjust(item.id, initial, '首次入库');
}
type Draw = { tickets: number; remaining: string };
function draw(id: string) {
  return db.prepare('SELECT * FROM growth_draws WHERE activity=? AND owner=?').get(id, owner()) as Draw | undefined;
}
export function ticketCount(classId: string, student: string) {
  return (
    db
      .prepare(
        `SELECT count(*) n FROM growth_orders o JOIN growth_seasons s ON s.id=o.season
    WHERE s.owner=? AND s.classId=? AND s.snapshot IS NULL AND o.student=? AND o.kind='ticket' AND o.used IS NULL AND o.held IS NULL`,
      )
      .get(owner(), classId, student) as { n: number }
  ).n;
}
function reserve(classId: string, student: string, hold: string, count: number) {
  const updated = db
    .prepare(
      `UPDATE growth_orders SET held=? WHERE id IN (
    SELECT o.id FROM growth_orders o JOIN growth_seasons s ON s.id=o.season
    WHERE s.owner=? AND s.classId=? AND s.snapshot IS NULL AND o.student=? AND o.kind='ticket' AND o.used IS NULL AND o.held IS NULL
    ORDER BY o.created LIMIT ?)`,
    )
    .run(hold, owner(), classId, student, count);
  ensure(updated.changes === count, '抽奖机会不足，请重新选择参与者或减少次数');
}
export function registerDraw(a: Activity) {
  const left: Record<string, number> = Object.create(null);
  for (const p of a.pool.prizes) {
    const old = rewardStore.catalogue().find((g) => g.id === p.id);
    if (!old)
      saveGift({ id: p.id, name: p.name, tier: p.tier, kind: p.kind }, '', p.kind === 'physical' ? p.quantity : 0);
    const item = gifts(a.classId).find((g) => g.id === p.id);
    ensure(
      item && !item.archived && item.drawable && item.kind === p.kind && item.name === p.name,
      '奖品为其他班专属或与目录不一致，请重新选择',
    );
    if (item.kind === 'physical' && p.quantity) {
      ensure(item.stock >= p.quantity, p.name + ' 库存不足，请在课堂奖励补货或减少本场份数');
      if (a.source === 'offline') {
        adjust(p.id, -p.quantity, '离线预留 ' + a.id);
        left[p.id] = p.quantity;
      }
    }
  }
  if (a.useTickets)
    for (const p of a.participants) {
      const count = p.drawCount ?? a.passes;
      ensure(ticketCount(a.classId, p.id) >= count, p.name + ' 抽奖机会不足，请减少次数');
      if (a.source === 'offline') reserve(a.classId, p.id, 'kit:' + a.id, count);
    }
  db.prepare('INSERT INTO growth_draws VALUES(?,?,?,?)').run(
    a.id,
    owner(),
    Number(!!a.useTickets),
    JSON.stringify(left),
  );
}
export function availablePool(a: Activity, rounds: Round[]) {
  if (!draw(a.id)) return a.pool;
  const visible = gifts(a.classId).filter((g) => g.drawable && !g.archived);
  const prizes = a.pool.prizes.map((p) => {
    const item = visible.find((g) => g.id === p.id);
    if (!item) return { ...p, quantity: 0 };
    if (p.kind !== 'physical') return p;
    const spent = rounds.filter((r) => r.outcome === 'won' && r.prize.id === p.id).length;
    return { ...p, quantity: Math.min(p.quantity, item.stock + spent) };
  });
  return { ...a.pool, prizes };
}
export function lockResources(a: Activity, r: Pending) {
  const state = draw(a.id);
  if (!state) return;
  if (r.prize.kind !== 'none')
    ensure(
      gifts(a.classId).some((g) => g.id === r.prize.id && g.drawable && !g.archived),
      '奖品已停用，请重新选择',
    );
  if (state.tickets) reserve(a.classId, r.studentId, 'round:' + r.id, 1);
  if (r.prize.kind === 'physical') {
    ensure(
      gifts(a.classId).some((g) => g.id === r.prize.id),
      '本班已不可使用该奖品',
    );
    adjust(r.prize.id, -1, '抽奖预留 ' + r.id);
  }
}
export function settleResources(a: Activity, r: Round) {
  const state = draw(a.id);
  if (!state) return;
  const offline = a.source === 'offline';
  if (offline) ensure(!a.endedAt, '离线库存已释放，无法继续导入');
  if (r.outcome === 'cancelled') {
    if (!offline) {
      db.prepare('UPDATE growth_orders SET held=NULL WHERE held=?').run('round:' + r.id);
      if (r.prize.kind === 'physical') adjust(r.prize.id, 1, '取消抽奖 ' + r.id);
    }
    return;
  }
  if (state.tickets) {
    const u = db
      .prepare(
        `UPDATE growth_orders SET used=?,held=NULL WHERE id=(
      SELECT id FROM growth_orders WHERE held=? AND student=? AND used IS NULL LIMIT 1)`,
      )
      .run(r.drawnAt, offline ? 'kit:' + a.id : 'round:' + r.id, r.studentId);
    ensure(u.changes, '没有预留的抽奖机会，请核对本场次数');
  }
  if (offline && r.prize.kind === 'physical') {
    const left = JSON.parse(state.remaining);
    const key = r.prize.id;
    const expected = a.pool.prizes.find((p) => p.id === key);
    if (expected) ensure(expected.kind === 'physical' && expected.name === r.prize.name, '离线实物与预留奖品不一致');
    if (Object.hasOwn(left, key)) {
      ensure(left[key] > 0, '已超过离线预留数量');
      left[key]--;
      db.prepare('UPDATE growth_draws SET remaining=? WHERE activity=?').run(JSON.stringify(left), a.id);
    } else {
      // Offline kits can award a substitute. Record an explicit incoming unit for a new substitution.
      const old = rewardStore.catalogue().find((p) => p.id === key);
      if (!old) saveGift({ ...r.prize, kind: 'physical' });
      const item = gifts(a.classId).find((g) => g.id === key);
      ensure(item?.kind === 'physical' && item.name === r.prize.name, '替换奖品与库存不符');
      const addedInKit = db
        .prepare('SELECT 1 FROM growth_stock_events WHERE owner=? AND prize=? AND reason=?')
        .get(owner(), key, '离线临时替换入库 ' + a.id);
      if ((!old || addedInKit) && !item.stock) adjust(key, 1, '离线临时替换入库 ' + a.id);
      adjust(key, -1, '离线奖品 ' + r.id);
    }
  }
}
export function closeKit(id: string, classId: string) {
  const a = rewardStore.activity(id);
  const state = draw(id);
  ensure(state && a?.source === 'offline' && a.classId === classId && !a.endedAt, '工具包无效或已结算');
  for (const [prize, n] of Object.entries<number>(JSON.parse(state.remaining)))
    if (n) adjust(prize, n, '离线释放 ' + id);
  db.prepare('UPDATE growth_orders SET held=NULL WHERE held=?').run('kit:' + id);
  rewardStore.endActivity(id, now());
}
