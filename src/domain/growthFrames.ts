import { affectsGrowth, type GrowthView } from './growth';
// Ledger order is authoritative even if a rule change and an award share a timestamp.
export function frames(view: GrowthView, id?: string) {
  const rules = view.versions ?? [];
  if (!rules.length) return [];
  const entries = view.entries.slice().reverse();
  const first = rules[0];
  const sums = new Map<string, { total: number; balance: number }>();
  let config = first.config;
  const events: { date: string; label: string; rules: typeof config; students: GrowthView['students'] }[] = [];
  function emit(date: string, label: string) {
    const students = view.students
      .filter((p) => !id || p.id === id)
      .map((p) => ({ ...p, ...(sums.get(p.id) ?? { total: 0, balance: 0 }), tickets: 0 }));
    events.push({ date, label, rules: config, students });
  }
  const apply = (entry: (typeof entries)[number]) => {
    const a = sums.get(entry.student) ?? { total: 0, balance: 0 };
    a.balance += entry.amount;
    if (affectsGrowth(entry)) a.total += entry.amount;
    sums.set(entry.student, a);
  };
  let offset = 0;
  while (offset < entries.length && entries[offset].created < first.created) apply(entries[offset++]);
  emit(first.created, offset ? '可回放起点' : '播种');
  let rule = 1;
  for (let i = offset; i <= entries.length; i++) {
    while (rule < rules.length && rules[rule].position <= i) {
      const r = rules[rule++];
      config = r.config;
      emit(r.created, '成长规则调整');
    }
    const e = entries[i];
    if (!e) break;
    apply(e);
    if (!id || e.student === id) emit(e.created, e.label + ' ' + (e.amount > 0 ? '+' : '') + e.amount);
  }
  return events;
}
