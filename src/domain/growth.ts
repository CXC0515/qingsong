import type { ClassroomLayout } from './types';
export const stages = ['松种', '松芽', '松苗', '幼松', '小松树', '青松', '苍松'];
export const caps = ['普通', '银', '金'];
export type GrowthRules = {
  deductions?: number[];
  quick?: number[];
  levels: number[];
  costs: number[];
};
export const defaults: GrowthRules = {
  levels: [0, 1, 5, 15, 35, 70, 120],
  costs: [5, 10, 15],
};
export type Pupil = { id: string; name: string; number: string; balance: number; total: number; tickets: number };
export type Policy = { enabled: boolean; items: Record<string, { every: number; points: number; active: boolean }> };
export const tierOf = (rules: GrowthRules, price: number) => rules.costs.filter((x) => price >= x).length - 1;
export type Gift = {
  price: number;
  drawable: boolean;
  archived: boolean;
  id: string;
  name: string;
  kind: 'physical' | 'voucher' | 'ticket';
  scope: string;
  stock: number;
};
export type Receipt = {
  grantReason?: string | null;
  expired?: boolean;
  id: string;
  student: string;
  prize: string;
  name: string;
  kind: Gift['kind'];
  price: number;
  created: string;
  used: string | null;
  held: string | null;
  activity?: string;
  last?: string;
  season: string;
};
export type Entry = {
  id: string;
  student: string;
  operation?: string | null;
  source: string;
  ref: string;
  label: string;
  amount: number;
  created: string;
};
export interface GrowthView {
  policy?: Policy;
  shared?: Policy;
  independent?: boolean;
  hidden?: string[];
  trees?: { season: string; cls: string; student: string; name: string; total: number; stage: number }[];
  versions?: { created: string; config: GrowthRules; position: number }[];
  departures?: { student: string; name: string; number: string; total: number; balance: number; created: string }[];
  className?: string;
  scores?: { id: string; title: string; score: number; fullScore: number; date: string }[];
  tasks?: { date: string; title: string }[];
  closed?: string;
  schedule?: { day: number; period: number; title: string }[];
  season: string;
  name: string;
  revision: number;
  rules: GrowthRules;
  students: Pupil[];
  layout: ClassroomLayout;
  projects: { key: string; label: string; category: string }[];
  gifts: Gift[];
  orders: Receipt[];
  entries: Entry[];
  history: { id: string; name: string }[];
  offline: { id: string; name: string }[];
}
export const stageOf = (rules: GrowthRules, total: number) =>
  Math.max(0, rules.levels.filter((x) => x <= total).length - 1);

export const defaultDeductions = [1, 2, 3, 5, 10];
export const beijingDay = (time = Date.now()) => new Date(time + 28800000).toISOString().slice(0, 10);
export const affectsGrowth = (e: Entry) => e.source !== 'exchange' && !e.source.endsWith('Debit');
export type ManualPoint = { original: Entry; last: Entry; active: boolean; before: boolean };

// Entries arrive newest first. Corrections point to the previous link, never overwrite it.
export function manualPoints(entries: Entry[], cutoff = Infinity) {
  const points = new Map<string, ManualPoint>();
  const tails = new Map<string, ManualPoint>();
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.source === 'water' || e.source === 'manualDebit') {
      const point = { original: e, last: e, active: true, before: Date.parse(e.created) < cutoff };
      points.set(e.id, point);
      tails.set(e.id, point);
    } else if (['undo', 'undoDebit', 'restore', 'restoreDebit', 'revert', 'revertDebit'].includes(e.source)) {
      const point = tails.get(e.ref);
      if (!point) continue;
      tails.delete(e.ref);
      point.last = e;
      point.active = !point.active;
      if (Date.parse(e.created) < cutoff) point.before = point.active;
      tails.set(e.id, point);
    }
  }
  return points;
}
export function recoveryPlan(entries: Entry[], cutoff: number, students: Set<string>) {
  return [...manualPoints(entries, cutoff).values()].filter(
    (p) => students.has(p.original.student) && p.active !== p.before,
  );
}
