import { z } from 'zod';

export const weightSchema = z.number().int().min(0).max(100);
const weights = z.object({ fresh: weightSchema, seen: weightSchema });
const id = z.string().min(1).max(160);
export const pickerStateSchema = z.object({
  excluded: z.array(id).max(2000),
  weights,
  overrides: z.record(id, weights.partial()),
  count: z.number().int().min(1).max(20),
  repeat: z.boolean(),
  sound: z.boolean(),
  speed: z.enum(['fast', 'standard', 'slow']).default('standard'),
  fireworks: z.boolean().default(true),
  batches: z.array(z.array(id).min(1).max(20)).max(10000),
});
export const pickerKitSchema = z.object({
  id: z.string().uuid(),
  className: z.string().min(1).max(200),
  students: z.array(z.object({
    id, name: z.string().min(1).max(200), studentNo: z.string().max(160),
  })).min(1).max(2000).refine(rows => new Set(rows.map(row => row.id)).size === rows.length),
  state: pickerStateSchema,
});
export type PickerState = z.infer<typeof pickerStateSchema>;
export type PickerKit = z.infer<typeof pickerKitSchema>;
export type PickerStudent = PickerKit['students'][number];

export const initialPickerState = (): PickerState => ({
  excluded: [], weights: { fresh: 2, seen: 1 }, overrides: {},
  count: 1, repeat: true, sound: true, speed: 'standard', fireworks: true, batches: [],
});

export function countCalls(batches: string[][]) {
  const counts = new Map<string, number>();
  for (const batch of batches) {
    for (const id of batch) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function currentWeight(state: PickerState, id: string, seen: boolean) {
  const key = seen ? 'seen' : 'fresh';
  return (Object.hasOwn(state.overrides, id) ? state.overrides[id][key] : undefined) ?? state.weights[key];
}

export function candidates(students: PickerStudent[], state: PickerState, counts: Map<string, number>) {
  const excluded = new Set(state.excluded);
  return students.flatMap(student => {
    const seen = counts.has(student.id);
    const weight = currentWeight(state, student.id, seen);
    return !excluded.has(student.id) && (state.repeat || !seen) && weight > 0 ? [{ student, weight }] : [];
  });
}

export function pickBatch(eligible: ReturnType<typeof candidates>, count: number, random = Math.random) {
  const remaining = [...eligible];
  const selected: PickerStudent[] = [];
  while (selected.length < count && remaining.length) {
    let ticket = random() * remaining.reduce((total, item) => total + item.weight, 0);
    const index = remaining.findIndex(item => (ticket -= item.weight) < 0);
    selected.push(remaining.splice(index < 0 ? remaining.length - 1 : index, 1)[0].student);
  }
  return selected;
}

export function restorePicker(key: string, initial: PickerState) {
  try {
    const stored = localStorage.getItem(key);
    if (stored) {
      const parsed = pickerStateSchema.safeParse(JSON.parse(stored));
      if (parsed.success) return parsed.data;
    }
  } catch {
    // The current tab can still run a round without browser storage.
  }
  return initial;
}
