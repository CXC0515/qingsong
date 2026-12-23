import { apiFetch } from './apiClient';
import type { GrowthView } from '../domain/growth';
import type { writeSchema } from '../../server/services/growth/service';
import type { z } from 'zod';
export type Mutation = z.infer<typeof writeSchema>;
export type Command = Mutation['command'];
export async function readGrowth(classId: string, archive = '', projection = false): Promise<GrowthView> {
  const query = new URLSearchParams({ classId });
  if (projection) query.set('projection', '1');
  if (archive) query.set('archive', archive);
  const result = await apiFetch('/api/growth?' + query, { signal: AbortSignal.timeout(15000) });
  if (!result.ok) throw Error('成长信息读取失败，请重新加载。');
  return result.json();
}
export async function mutateGrowth(data: Mutation) {
  const result = await apiFetch('/api/growth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(15000),
  });
  if (result.status >= 500) throw Error('unknown');
  return result.ok ? '' : (await result.json()).message || '未保存，请刷新后重试。';
}
