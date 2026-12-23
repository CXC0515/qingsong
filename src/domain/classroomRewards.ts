export const tiers = [
  { id: 'common', label: '普通', weight: 50, color: '#92caa2' },
  { id: 'uncommon', label: '少见', weight: 25, color: '#9dc8df' },
  { id: 'rare', label: '稀有', weight: 15, color: '#c2b1e2' },
  { id: 'precious', label: '珍稀', weight: 7, color: '#f4aa9c' },
  { id: 'epic', label: '史诗', weight: 2, color: '#f6bd88' },
  { id: 'gold', label: '传说', weight: 1, color: '#ffde21' },
] as const;

export const games = { wheel: '转盘', gashapon: '扭蛋机', slot: '老虎机' } as const;
export const slotSymbols = {
  ticket: '作业券', 'seat-ticket': '座位券', 'milk-tea': '珍珠奶茶', star: '星星', gift: '礼物盒',
  pencil: '铅笔', bookmark: '书签', basketball: '篮球', bell: '铃铛', cherry: '樱桃', melon: '西瓜',
  block: '方块', 'seven-red': '777',
} as const;
export type Game = keyof typeof games;
export type Tier = typeof tiers[number]['id'];

export interface Prize {
  id: string;
  name: string;
  kind: 'physical' | 'voucher' | 'none';
  tier: Tier;
}
export interface CataloguePrize extends Omit<Prize, 'kind'> {
  kind: 'physical' | 'voucher';
}
export interface PoolPrize extends CataloguePrize { quantity: number }
export interface Pool {
  prizes: PoolPrize[];
  weights: Record<Tier, number>;
  thanks: number;
  maxWins: number;
  slotBindings: Record<string, string>;
}
export interface Package {
  id: string;
  name: string;
  pool: Pool;
  revision: number;
}
export interface Participant { id: string; name: string; number: string; drawCount?: number }
export const maxStudentDraws = 20;
export interface Round {
  id: string;
  sequence: number;
  studentId: string;
  prize: Prize;
  drawnAt: string;
  slotSymbol?: keyof typeof slotSymbols;
  resolvedAt: string;
  outcome: 'won' | 'thanks' | 'cancelled';
}
export type Pending = Omit<Round, 'resolvedAt' | 'outcome'>;
export interface Activity {
  useTickets?: boolean;
  id: string;
  source: 'online' | 'offline';
  kitId: string | null;
  classId: string;
  className: string;
  name: string;
  date: string;
  reason: string;
  game: Game;
  passes: number;
  participants: Participant[];
  pool: Pool;
  pending: Pending | null;
  endedAt?: string;
}
export interface Reward {
  expired?:boolean;
  id: string;
  activityId: string;
  activityName: string;
  className: string;
  studentId: string;
  studentName: string;
  prize: Prize;
  drawnAt: string;
  admittedAt: string;
  admittedBy: string;
  state: 'pending' | 'redeemed' | 'revoked';
  events: Array<{ id: string; action: 'redeem' | 'undo' | 'revoke'; actor: string; at: string; note: string }>;
}
export interface ActivityDetail { activity: Activity; rounds: Round[]; rewards: Reward[] }
export const rewardImportLimitBytes = 8 * 1024 * 1024;

export interface ExportFile {
  format: 'qingsong-classroom-rewards';
  version: 1;
  kitId: string;
  activityId: string;
  classId: string;
  game: Game;
  exportedAt: string;
  rounds: Round[];
}
export interface ImportRow {
  id: string;
  student: string;
  prize: string;
  outcome: Round['outcome'] | null;
  status: 'ready' | 'duplicate' | 'invalid';
  message?: string;
}
export const thanksPrize: Prize = { id: 'thanks', name: '谢谢参与', kind: 'none', tier: 'common' };
export const defaultPool = (): Pool => ({
  prizes: [],
  weights: Object.fromEntries(tiers.map(tier => [tier.id, tier.weight])) as Pool['weights'],
  thanks: 0,
  maxWins: 1,
  slotBindings: {},
});

export function remainingPrizes(pool: Pool, rounds: Round[]) {
  const used = new Map<string, number>();
  for (const round of rounds) {
    if (round.outcome !== 'cancelled') used.set(round.prize.id, (used.get(round.prize.id) ?? 0) + 1);
  }
  return [...pool.prizes, { ...thanksPrize, quantity: pool.thanks }].map(prize => ({
    ...prize,
    quantity: Math.max(0, prize.quantity - (used.get(prize.id) ?? 0)),
  }));
}

export function distribution(pool: Pool, rounds: Round[], game: Game) {
  const bindings = new Set(Object.values(pool.slotBindings));
  const available = remainingPrizes(pool, rounds).filter(prize => prize.quantity > 0 && pool.weights[prize.tier] > 0
    && (game !== 'slot' || prize.kind === 'none' || bindings.has(prize.id)));
  const tierStock = new Map<Tier, number>();
  for (const prize of available) tierStock.set(prize.tier, (tierStock.get(prize.tier) ?? 0) + prize.quantity);
  const totalWeight = [...tierStock.keys()].reduce((sum, tier) => sum + pool.weights[tier], 0);
  return available.map(prize => ({
    ...prize,
    probability: pool.weights[prize.tier] / totalWeight * prize.quantity / tierStock.get(prize.tier)!,
  }));
}

export function nextParticipant(activity: Activity, rounds: Round[]) {
  const settled = rounds.filter(round => round.outcome !== 'cancelled');
  const turns = new Map<string, number>();
  const wins = new Map<string, number>();
  for (const round of settled) {
    turns.set(round.studentId, (turns.get(round.studentId) ?? 0) + 1);
    if (round.outcome === 'won') wins.set(round.studentId, (wins.get(round.studentId) ?? 0) + 1);
  }
  const eligible = activity.participants.filter(student => (turns.get(student.id) ?? 0) < (student.drawCount ?? activity.passes)
    && (wins.get(student.id) ?? 0) < activity.pool.maxWins);
  const last = settled.at(-1);
  if (!last) return eligible[0];
  const continuing = eligible.find(student => student.id === last.studentId && student.drawCount !== undefined);
  if (continuing) return continuing;
  const after = new Set(activity.participants.slice(activity.participants.findIndex(student => student.id === last.studentId) + 1).map(student => student.id));
  return eligible.find(student => after.has(student.id)) ?? eligible[0];
}

export function lockRound(activity: Activity, pool: Pool, rounds: Round[], id: string, drawnAt: string, random: number): Pending | null {
  const student = nextParticipant(activity, rounds);
  const entries = distribution(pool, rounds, activity.game);
  if (!student || !entries.length) return null;
  const { id: prizeId, name, tier, kind } = entries.find(entry => (random -= entry.probability) < 0) ?? entries.at(-1)!;
  const slotSymbol = activity.game === 'slot' && kind !== 'none'
    ? Object.entries(pool.slotBindings).find(([, bound]) => bound === prizeId)?.[0] as keyof typeof slotSymbols | undefined
    : undefined;
  return { id, sequence: (rounds.at(-1)?.sequence ?? 0) + 1, studentId: student.id, prize: { id: prizeId, name, tier, kind }, drawnAt,
    ...(slotSymbol ? { slotSymbol } : {}) };
}

export function settleRound(pending: Pending, cancel: boolean, resolvedAt: string): Round {
  return { ...pending, resolvedAt, outcome: cancel ? 'cancelled' : pending.prize.kind === 'none' ? 'thanks' : 'won' };
}
