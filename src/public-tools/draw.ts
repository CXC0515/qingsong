import { defaultPool, slotSymbols, tiers, type Round } from '../domain/classroomRewards';
import type { PickerStudent } from '../features/classroom-name-picker/model';
import { parseList } from './registry';

export type Mode = 'people' | 'prizes' | 'both';
export type Item = { name: string; stock: string; weight: string };
export const symbols = Object.keys(slotSymbols) as (keyof typeof slotSymbols)[];
export const item = (name = '', stock = '', weight = ''): Item => ({ name, stock, weight });
export const limit = (tool: string) => (tool === 'lucky' ? symbols.length : 40);
export function parseRoster(text: string): PickerStudent[] {
  const lines = text.split(/\r?\n/).filter((s) => s.trim());
  const header = lines[0]?.split('\t').map((s) => s.trim()) ?? [];
  const col = header.findIndex((s) => ['姓名', '名字', '学生姓名'].includes(s));
  const no = header.indexOf('学号');
  const records = (col >= 0 ? lines.slice(1) : lines).flatMap((line) => {
    const cells = line.split('\t').map((s) => s.trim());
    if (col > 0 && cells.length === 1) return [{ name: cells[0], studentNo: '' }];
    if (col >= 0) return [{ name: cells[col] || '', studentNo: cells[no] || '' }];
    if (cells.length === 2 && /^\d+$/.test(cells[0])) return [{ name: cells[1], studentNo: cells[0] }];
    return parseList(line).map((name) => ({ name, studentNo: '' }));
  });
  return records.map((row, i) => ({ ...row, id: String(i + 1) }));
}
export function validateItems(rows: Item[], max: number) {
  if (rows.length > max) return '这个工具最多支持 ' + max + ' 种奖品';
  for (const [i, row] of rows.entries()) {
    const prefix = '第 ' + (i + 1) + ' 行';
    if (!row.name.trim() || row.name.length > 40) return prefix + '请填写 1 至 40 字的奖品名称';
    if (row.stock && row.stock !== '不限' && !/^[1-9]\d{0,5}$/.test(row.stock))
      return prefix + '数量请填 1 至 999999，留空表示不限';
    if (row.weight && !/^[1-9]\d{0,3}$/.test(row.weight)) return prefix + '权重请填 1 至 9999，留空默认为 1';
  }
  return '';
}
export function available(people: PickerStudent[], repeat: boolean, rounds: Round[]) {
  const used = new Set(rounds.map((r) => r.studentId));
  return repeat ? people : people.filter((p) => !used.has(p.id));
}
export function stockLeft(items: Item[], rounds: Round[], repeat: boolean) {
  const used = new Map<string, number>();
  for (const r of rounds) used.set(r.prize.id, (used.get(r.prize.id) ?? 0) + 1);
  return items.map((row, i) =>
    Math.max(0, (repeat ? Number(row.stock) || Infinity : 1) - (used.get(String(i)) ?? 0)),
  );
}
// The shared stage uses quantity for relative odds. Only confirmed rounds consume actual inventory.
export function stagePool(items: Item[], left: number[], headcount: number, peopleOnly: boolean) {
  const pool = defaultPool();
  const count = Math.min(12, headcount);
  const options = peopleOnly
    ? Array.from({ length: count }, (_, i) =>
        item(String(i + 1) + '号', '', String(Math.ceil((headcount - i) / count))),
      )
    : items;
  pool.prizes = options.map((row, i) => ({
    id: String(i),
    name: row.name,
    tier: tiers[i % tiers.length].id,
    kind: 'physical',
    quantity: headcount && (peopleOnly || left[i] > 0) ? Number(row.weight || 1) : 0,
  }));
  for (const tier of tiers)
    pool.weights[tier.id] = pool.prizes.filter((p) => p.tier === tier.id).reduce((n, p) => n + p.quantity, 0);
  pool.slotBindings = Object.fromEntries(symbols.slice(0, options.length).map((s, i) => [s, String(i)]));
  return pool;
}
export function resultRows(rounds: Round[], people: PickerStudent[], items: Item[]) {
  const byId = new Map(people.map((p) => [p.id, p]));
  return rounds.map((r) => [
    r.sequence,
    byId.get(r.studentId)?.studentNo || '',
    byId.get(r.studentId)?.name || '',
    items[Number(r.prize.id)]?.name || '',
    new Date(r.drawnAt).toLocaleString('zh-CN'),
  ]);
}
