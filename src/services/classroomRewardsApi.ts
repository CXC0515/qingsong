import type { Activity, ActivityDetail, Game, ImportRow, Package, Pool, CataloguePrize, Reward } from '../domain/classroomRewards';
import { apiFetch } from './apiClient';

const base = '/api/classroom-rewards';
async function request(path: string, body?: unknown) {
  let response: Response;
  try {
    response = await apiFetch(base + path, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error(body === undefined ? '连接中断，请重试读取。' : '尚未确认是否保存。请刷新核对，或重试原操作。');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.message ?? (response.status === 413 ? '文件超过 8 MB，本次未导入。' : '未能完成操作，请刷新核对后重试。'));
  }
  return response;
}
const json = async <T>(path: string, body?: unknown): Promise<T> => (await request(path, body)).json();
const activityPath = (id: string) => '/activities/' + encodeURIComponent(id);

export interface StartActivity {
  useTickets?: boolean;
  id: string; source: Activity['source']; classId: string; participantIds: string[];
  pool: Pool; game: Game; date: string; name: string; reason: string; passes: number; drawCounts?: Record<string, number>;
}
export const rewardsApi = {
  packages: () => json<Package[]>('/packages'),
  savePackage: (value: Package) => json<Package>('/packages', value),
  catalogue: () => json<CataloguePrize[]>('/catalogue'),
  savePrize: (prize: CataloguePrize) => json<CataloguePrize>('/catalogue', prize),
  activities: (filters: URLSearchParams) => json<Activity[]>('/activities?' + filters),
  create: (value: StartActivity) => json<Activity>('/activities', value),
  activity: (id: string) => json<ActivityDetail>(activityPath(id)),
  html: async (id: string) => (await request(activityPath(id) + '/html')).blob(),
  draw: (activityId: string, id: string, after: number) => json<ActivityDetail>(activityPath(activityId) + '/draw', { id, after }),
  finish: (activityId: string, id: string, cancel: boolean) => json<ActivityDetail>(activityPath(activityId) + '/finish', { id, cancel }),
  end: (activityId: string) => json<ActivityDetail>(activityPath(activityId) + '/end', {}),
  import: (data: unknown, save: boolean) => json<{ activityId: string; added: number; rows: ImportRow[]; hasSavedRounds: boolean }>(save ? '/import' : '/import/preview', data),
  student: (id: string) => json<Reward[]>('/students/' + encodeURIComponent(id)),
  transition: (reward: Reward, id: string, action: Reward['events'][number]['action'], note: string) =>
    json<Reward>('/rewards/' + encodeURIComponent(reward.id), { id, action, note, expectedEvent: reward.events.at(-1)?.id ?? null }),
};
