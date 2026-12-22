import {db as rosterDb} from '../growth/ledger';
import {availablePool,adjust,registerDraw,lockResources,settleResources} from '../growth/inventory';
import { randomInt, randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { distribution, lockRound, settleRound, thanksPrize,
  type Activity, type ActivityDetail, type ImportRow, type Package, type Round, type Reward } from '../../../src/domain/classroomRewards';
import { getWorkspaceContext } from '../../context/workspaceContext';
import { rewardStore as store } from '../../repositories/classroomRewardsRepository';
import { listClasses, listStudents } from '../../repositories/rosterRepository';
import { activitySchema, importSchema, roundSchema } from '../../schemas/classroomRewards';

export class RewardError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function requireActivity(id: string): Activity {
  const activity = store.activity(id);
  if (!activity) throw new RewardError(404, '当前工作区找不到这场活动，请核对班级与活动编号。');
  return activity;
}

export function getActivityDetail(id: string): ActivityDetail {
  return { activity: requireActivity(id), rounds: store.rounds(id), rewards: store.rewards('activity', id) };
}

export function savePackage(input: Package) {
  return store.transaction(() => {
    const previous = store.packages().find(item => item.id === input.id);
    if (previous && previous.name === input.name && JSON.stringify(previous.pool) === JSON.stringify(input.pool)
        && previous.revision === input.revision + 1) return previous;
    if (!store.savePackage(getWorkspaceContext().userId, input.id, input.name, input.pool, input.revision)) {
      throw new RewardError(409, '套餐已被更新，本次修改未保存。请重新套用套餐或另存为新套餐。');
    }
    return { ...input, revision: input.revision + 1 };
  });
}

export function createActivity(input: z.infer<typeof activitySchema>) {
  return store.transaction(() => {
    const existing = store.activity(input.id);
    const config = {
      ...(input.useTickets?{useTickets:true}:{}),
      id: input.id, source: input.source, classId: input.classId, name: input.name, date: input.date,
      reason: input.reason, game: input.game, passes: input.passes, pool: input.pool,
    };
    const drawCountFor = (id: string) => input.drawCounts === undefined ? undefined
      : Object.hasOwn(input.drawCounts, id) ? input.drawCounts[id] : input.passes;
    if (existing) {
      const { className, participants, kitId, pending, endedAt, ...saved } = existing;
      if (JSON.stringify(saved) !== JSON.stringify(config)
          || JSON.stringify(participants.map(student => [student.id, student.drawCount]))
            !== JSON.stringify(input.participantIds.map(id => [id, drawCountFor(id)]))) {
        throw new RewardError(409, '活动编号对应另一份配置，本次未保存。请查看已有活动。');
      }
      return existing;
    }
    const schoolClass = listClasses().find(item => item.id === input.classId && item.status === 'active');
    if (!schoolClass) throw new RewardError(404, '班级不存在或已归档，本次未创建活动。请选择授课中的班级。');
    const roster = new Map(listStudents(input.classId).filter(student => student.enrollmentStatus === 'active')
      .map(student => [student.studentId, student]));
    const participants = input.participantIds.map(id => {
      const student = roster.get(id);
      if (!student) throw new RewardError(422, '参与名单中有学生已不在本班，本次未创建活动。请刷新名单。');
      return { id, name: student.name, number: student.studentNo, drawCount: drawCountFor(id) };
    });
    if (!distribution(input.pool, [], input.game).length) {
      throw new RewardError(422, '没有可抽奖品，本次未创建活动。请检查份数和等级权重。');
    }
    const activity: Activity = {
      ...config, className: schoolClass.name, participants,
      kitId: input.source === 'offline' ? randomUUID() : null, pending: null,
    };
    store.insertActivity(activity);
    registerDraw(activity);
    return activity;
  });
}

export function drawOnline(activityId: string, id: string, after: number) {
  return store.transaction(() => {
    const activity = requireActivity(activityId);
    if (activity.source !== 'online') throw new RewardError(409, '请在离线 HTML 中抽奖，本次没有生成结果。');
    if (activity.pending) return getActivityDetail(activityId);
    const used = store.round(id);
    if (used?.activityId === activityId) return getActivityDetail(activityId);
    if (used) throw new RewardError(409, '轮次编号已用于另一场活动，本次没有生成结果。');
    if (activity.endedAt) throw new RewardError(409, '本场抽奖已结束，没有生成新结果。请重新读取活动。');
    const rounds = store.rounds(activityId);
    if ((rounds.at(-1)?.sequence ?? 0) !== after) return getActivityDetail(activityId);
    const pending = lockRound(activity, availablePool(activity,rounds), rounds, id, new Date().toISOString(), randomInt(2 ** 32) / 2 ** 32);
    if (!pending) throw new RewardError(422, '参与轮次已结束或库存不足，本次未抽取。请核对奖品库存或结束本场。');
    lockResources(activity,pending);
    store.setPending(activityId, pending);
    return getActivityDetail(activityId);
  });
}

export function finishOnline(activityId: string, id: string, cancel: boolean) {
  return store.transaction(() => {
    const activity = requireActivity(activityId);
    const existing = store.round(id);
    if (existing?.activityId === activityId) {
      if ((existing.round.outcome === 'cancelled') !== cancel) {
        throw new RewardError(409, '该轮已有不同处理结果，请刷新查看记录。');
      }
      return getActivityDetail(activityId);
    }
    if (activity.source !== 'online' || activity.pending?.id !== id) {
      throw new RewardError(409, '待确认轮次已变化，本次未保存。请刷新核对结果。');
    }
    const resolved = settleRound(activity.pending, cancel, new Date().toISOString());
    settleResources(activity, resolved);
    store.insertRound(activityId, resolved);
    store.setPending(activityId, null);
    return getActivityDetail(activityId);
  });
}

export function endOnline(activityId: string) {
  return store.transaction(() => {
    const activity = requireActivity(activityId);
    if (activity.source !== 'online') throw new RewardError(409, '离线活动请在 HTML 中完成抽奖，再导入结果。');
    if (activity.pending) throw new RewardError(409, '本场尚未结束。请重新读取后确认或取消本轮结果。');
    if (!activity.endedAt) store.endActivity(activityId, new Date().toISOString());
    return getActivityDetail(activityId);
  });
}

export function importRounds(file: z.infer<typeof importSchema>, save: boolean) {
  const run = () => {
    const activity = requireActivity(file.activityId);
    if (activity.source !== 'offline' || activity.kitId !== file.kitId
        || activity.classId !== file.classId || activity.game !== file.game) {
      throw new RewardError(422, '文件与本工作区的工具包、班级或玩法不匹配，本次未导入。');
    }
    // The registered roster establishes membership at download time, including later transfers.
    const members = new Map(activity.participants.map(student => [student.id, student]));
    const recorded = new Map(store.rounds(activity.id).map(round => [round.sequence, round.id]));
    const hasSavedRounds = recorded.size > 0;
    const encountered = new Map<string, Round>();
    let added = 0;
    const rows = file.rounds.map((raw, index): ImportRow => {
      const parsed = roundSchema.safeParse(raw);
      if (!parsed.success) {
        const id = typeof raw === 'object' && raw && 'id' in raw && typeof raw.id === 'string' ? raw.id : '第 ' + (index + 1) + ' 笔';
        return { id, student: '', prize: '', outcome: null, status: 'invalid', message: '记录格式无效，请核对原始导出。' };
      }
      const round = parsed.data;
      const member = members.get(round.studentId);
      const base = { id: round.id, student: member ? member.name + '（' + member.number + '）' : round.studentId,
        prize: round.prize.name, outcome: round.outcome };
      const invalid = (message: string): ImportRow => ({ ...base, status: 'invalid', message });
      const existing = store.round(round.id);
      const prior = existing?.round ?? encountered.get(round.id);
      if (prior) {
        if (existing && existing.activityId !== activity.id) return invalid('记录编号已用于另一场活动。');
        const changed = ([...new Set([...Object.keys(prior), ...Object.keys(round)])] as (keyof Round)[]).filter(key => JSON.stringify(prior[key]) !== JSON.stringify(round[key]));
        return changed.length ? invalid('同一记录编号内容不同（' + changed.map(key => ({
          id: '编号', sequence: '轮次', studentId: '学生', prize: '奖品', slotSymbol: '图案', drawnAt: '抽取时间', resolvedAt: '确认时间', outcome: '处理结果',
        })[key]).join('、') + '）。') : { ...base, status: 'duplicate' };
      }
      if (!member) return invalid('学生内部编号不在该场下载时的班级名单内。');
      if ((round.prize.id === thanksPrize.id) !== (round.prize.kind === 'none')
          || (round.outcome !== 'cancelled' && (round.outcome === 'thanks') !== (round.prize.kind === 'none'))
          || ((file.game === 'slot' && round.prize.kind !== 'none') !== Boolean(round.slotSymbol))
          || (round.slotSymbol === 'seven-red' && round.prize.tier !== 'gold')
          || Date.parse(round.resolvedAt) < Date.parse(round.drawnAt)) return invalid('奖品类型、时间或处理结果不一致。');
      if (recorded.has(round.sequence)) return invalid('该场第 ' + round.sequence + ' 轮已有另一笔记录。');
      recorded.set(round.sequence, round.id);
      encountered.set(round.id, round);
      if (save) {
        settleResources(activity,round);
        store.insertRound(activity.id, round);
        added++;
      }
      return { ...base, status: 'ready' };
    });
    return { activityId: activity.id, rows, added, hasSavedRounds: hasSavedRounds || added > 0 };
  };
  return save ? store.transaction(run) : run();
}

export function changeReward(rewardId: string, operationId: string, action: Reward['events'][number]['action'], note: string, expectedEvent: string | null) {
  return store.transaction(() => {
    const reward = store.rewards('reward', rewardId)[0];
    if (!reward) throw new RewardError(404, '当前工作区找不到这笔奖励。');
    if(rosterDb.prepare('SELECT 1 FROM expired_rewards WHERE id=?').get(rewardId))throw new RewardError(409,'本学期已结束，电子券已失效，未更改记录。');
    const actor = getWorkspaceContext().userId;
    const existing = store.event(operationId);
    if (existing) {
      if (existing.rewardId === rewardId && existing.action === action && existing.actor === actor && existing.note === note) return reward;
      throw new RewardError(409, '办理编号已被使用，本次未保存。');
    }
    if (action === 'redeem' && reward.state === 'redeemed') return reward;
    if ((reward.events.at(-1)?.id ?? null) !== expectedEvent) throw new RewardError(409, '兑奖状态已变化，本次未保存。请刷新记录后再办理。');
    if (action !== 'redeem' && !note) throw new RewardError(422, '请填写更正原因，当前记录尚未更改。');
    if ((action === 'undo' && reward.state !== 'redeemed') || (action !== 'undo' && reward.state !== 'pending')) {
      throw new RewardError(409, '当前奖励状态不支持此操作，记录未更改。');
    }
    const state = { redeem: 'redeemed', undo: 'pending', revoke: 'revoked' } as const;
    if(action==='revoke' && reward.prize.kind==='physical' && store.tracked(reward.activityId))adjust(reward.prize.id,1,'撤销中奖 '+rewardId);
    store.transition(rewardId, { id: operationId, action, note, actor, at: new Date().toISOString() }, state[action]);
    return store.rewards('reward', rewardId)[0];
  });
}
