import type { ClassroomLayout } from './types';
export const stages = ['松种', '松芽', '松苗', '幼松', '小松树', '青松', '苍松'];
export const caps = ['普通', '银', '金'];
export type GrowthRules = {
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
