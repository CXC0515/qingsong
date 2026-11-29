import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { defaultPool, distribution, lockRound, nextParticipant, remainingPrizes, settleRound, type ExportFile, type Pool } from '../../../src/domain/classroomRewards';

const root = mkdtempSync(path.join(tmpdir(), 'qingsong-reward-tests-'));
process.env.APP_DATA_ROOT = root;
const { createWorkspaceContext, runWithWorkspace } = await import('../../context/workspaceContext');
const { closeRosterDatabase } = await import('../../database/rosterDatabase');
const { createClass, createStudent } = await import('../../repositories/rosterRepository');
const { rewardStore } = await import('../../repositories/classroomRewardsRepository');
const { createActivity, drawOnline, endOnline, finishOnline, importRounds, changeReward, savePackage, getActivityDetail } = await import('./classroomRewardsService');
const { renderClassroomRewardsHtml } = await import('./classroomRewardsHtml');

const workspace = createWorkspaceContext('primary-teacher', 'rewards-primary', 'teacher');
const sameWorkspace = createWorkspaceContext('other-teacher', 'rewards-primary', 'teacher');
const otherWorkspace = createWorkspaceContext('primary-teacher', 'rewards-secondary', 'teacher');
const { classId, first, second } = runWithWorkspace(workspace, () => {
  const schoolClass = createClass({ name: '测试班', grade: '七年级', term: '2026', headTeacher: '老师', status: 'active' });
  const first = createStudent({ classId: schoolClass.id, name: '同名', studentNo: '01' });
  const second = createStudent({ classId: schoolClass.id, name: '同名', studentNo: '02' });
  return { classId: schoolClass.id, first: first.id, second: second.id };
});

after(() => { closeRosterDatabase(); rmSync(root, { recursive: true, force: true }); });

const pool: Pool = {
  ...defaultPool(),
  prizes: [{ id: 'voucher', name: '免作业券', kind: 'voucher', quantity: 5, tier: 'gold' }],
};
const setup = {
  classId, name: '实验场次', date: '2026-11-29', reason: '', participantIds: [first, second],
  passes: 3, source: 'online', game: 'wheel', pool,
} as const;
const config = { ...setup, participantIds: [...setup.participantIds] };
const now = '2026-11-29T01:00:00.000Z';

test('shared weighted draw reserves, cancels, and counts student wins independently of participation slips', () => {
  runWithWorkspace(workspace, () => {
    const customPool: Pool = {
      ...pool, thanks: 3, maxWins: 2,
      prizes: [...pool.prizes, { id: 'gold2', name: '书', kind: 'physical', quantity: 5, tier: 'gold' }],
    };
    const activity = createActivity({ ...config, id: 'rules', pool: customPool });
    const probabilities = distribution(customPool, [], 'wheel');
    assert.equal(probabilities[0].probability, 1 / 102);
    assert.equal(probabilities[2].probability, 50 / 51);
    const a = lockRound(activity, customPool, [], 'a', now, 0)!;
    const cancelled = settleRound(a, true, now);
    assert.deepEqual(remainingPrizes(customPool, [cancelled]), remainingPrizes(customPool, []));
    const b = settleRound(lockRound(activity, customPool, [cancelled], 'b', now, 0)!, false, now);
    assert.equal(b.studentId, first);
    const c = settleRound(lockRound(activity, customPool, [cancelled, b], 'c', now, 0.9)!, false, now);
    assert.equal(c.studentId, second);
    assert.equal(c.outcome, 'thanks');
    const d = settleRound(lockRound(activity, customPool, [cancelled, b, c], 'd', now, 0)!, false, now);
    assert.equal(d.studentId, first);
    const e = settleRound(lockRound(activity, customPool, [cancelled, b, c, d], 'e', now, 0)!, false, now);
    assert.equal(e.studentId, second);
    assert.equal(lockRound(activity, customPool, [cancelled, b, c, d, e], 'f', now, 0)!.studentId, second);
  });
});

test('teachers have private presets and preserved per-activity starting snapshots', () => {
  runWithWorkspace(workspace, () => {
    const original = savePackage({ id: 'original', name: '套餐', pool, revision: 0 });
    const oldActivity = createActivity({ ...config, id: 'old-snapshot', pool: original.pool, source: 'offline' });
    const changed = { ...pool, prizes: [{ ...pool.prizes[0], quantity: 10 }] };
    assert.equal(savePackage({ ...original, pool: changed }).revision, 2);
    assert.equal(savePackage({ ...original, id: 'copy', pool: changed, revision: 0 }).revision, 1);
    assert.equal(getActivityDetail(oldActivity.id).activity.pool.prizes[0].quantity, 5);
  });
  runWithWorkspace(sameWorkspace, () => assert.deepEqual(rewardStore.packages(), []));
});

test('online retries resolve one reward and stale actions cannot overwrite the state', () => {
  runWithWorkspace(workspace, () => {
    const activity = createActivity({ ...config, id: 'online' });
    const list = () => rewardStore.activities(classId, config.date, config.date);
    assert.ok(list().some(item => item.id === activity.id && !item.endedAt));
    const pending = drawOnline(activity.id, 'online-round', 0).activity.pending!;
    assert.throws(() => endOnline(activity.id), /确认或取消本轮结果/);
    assert.deepEqual(drawOnline(activity.id, 'second-tab', 0).activity.pending, pending);
    assert.equal(finishOnline(activity.id, pending.id, false).rewards.length, 1);
    assert.equal(finishOnline(activity.id, pending.id, false).rewards.length, 1);
    assert.throws(() => finishOnline(activity.id, pending.id, true), /不同处理结果/);
    assert.equal(drawOnline(activity.id, 'stale-round', 0).activity.pending, null);
    const ended = endOnline(activity.id);
    assert.ok(ended.activity.endedAt);
    assert.equal(list().find(item => item.id === activity.id)?.endedAt, ended.activity.endedAt);
    assert.deepEqual(endOnline(activity.id), ended);
    assert.equal(createActivity({ ...config, id: activity.id }).endedAt, ended.activity.endedAt);
    assert.throws(() => drawOnline(activity.id, 'after-end', 1), /本场抽奖已结束/);
    const redeemed = changeReward(pending.id, 'use-voucher', 'redeem', '本周作业', null);
    assert.equal(redeemed.state, 'redeemed');
    assert.equal(changeReward(pending.id, 'other-tab', 'redeem', '', null).events.length, 1);
    assert.throws(() => changeReward(pending.id, 'wrong-version', 'undo', '误触', null), /状态已变化/);
    assert.equal(changeReward(pending.id, 'undo-redemption', 'undo', '误触', 'use-voucher').state, 'pending');
    assert.equal(changeReward(pending.id, 'use-voucher', 'redeem', '本周作业', null).state, 'pending');
  });
});

test('individual draw counts are consecutive and respect the win limit while legacy activities rotate', () => {
  runWithWorkspace(workspace, () => {
    const input = { ...config, id: 'individual', passes: 1,
      drawCounts: { [first]: 2 }, pool: { ...pool, maxWins: 2 } };
    const activity = createActivity(input);
    assert.deepEqual(activity.participants.map(student => student.drawCount), [2, 1]);
    assert.equal(createActivity({ ...input, drawCounts: { [second]: 1, [first]: 2 } }).id, activity.id);
    assert.throws(() => createActivity({ ...input, drawCounts: { [first]: 3 } }), /另一份配置/);
    const firstDraw = drawOnline(activity.id, 'individual-1', 0).activity.pending!;
    const cancelled = finishOnline(activity.id, firstDraw.id, true);
    assert.equal(nextParticipant(activity, cancelled.rounds)?.id, first);

    const studentIds = [];
    for (const sequence of [2, 3, 4]) {
      const pending = drawOnline(activity.id, 'individual-' + sequence, sequence - 1).activity.pending!;
      studentIds.push(pending.studentId);
      finishOnline(activity.id, pending.id, false);
    }
    assert.deepEqual(studentIds, [first, first, second]);
    const completed = getActivityDetail(activity.id);
    assert.equal(completed.rewards.length, 3);
    assert.equal(nextParticipant(activity, completed.rounds), undefined);
    assert.equal(nextParticipant({ ...activity, pool: { ...pool, maxWins: 1 } }, completed.rounds.slice(0, 2))?.id, second);

    const legacy = createActivity({ ...config, id: 'legacy-turns', passes: 2, pool: input.pool });
    assert.equal(nextParticipant(legacy, completed.rounds.slice(0, 2))?.id, second);
  });
});

test('offline import is partial and idempotent, preserving actual prizes, student IDs, and prior redemption', () => {
  let file: ExportFile;
  runWithWorkspace(workspace, () => {
    const activity = createActivity({ ...config, id: 'offline', source: 'offline', game: 'slot',
      pool: { ...pool, slotBindings: { star: 'voucher' } } });
    const actual = { id: 'actual', name: '临时换成书签', kind: 'physical', tier: 'epic' } as const;
    const firstRound = { id: 'offline-round-1', sequence: 1, studentId: first, slotSymbol: 'gift' as const,
      prize: actual, drawnAt: now, resolvedAt: now, outcome: 'won' as const };
    const secondRound = { ...firstRound, id: 'offline-round-2', sequence: 2, studentId: 'missing' };
    file = { format: 'qingsong-classroom-rewards', version: 1, kitId: activity.kitId!, activityId: activity.id,
      classId, game: 'slot', exportedAt: now, rounds: [firstRound, secondRound] };
    const visible = () => rewardStore.activities(classId, config.date, config.date).some(item => item.id === activity.id);
    assert.equal(visible(), false);
    assert.throws(() => endOnline(activity.id), /离线活动/);
    const preview = importRounds(file, false);
    assert.deepEqual(preview.rows.map(row => row.status), ['ready', 'invalid']);
    assert.equal(preview.hasSavedRounds, false);
    assert.equal(importRounds({ ...file, rounds: [secondRound] }, true).hasSavedRounds, false);
    assert.equal(visible(), false);
    const imported = importRounds(file, true);
    assert.equal(imported.added, 1);
    assert.equal(imported.hasSavedRounds, true);
    assert.equal(visible(), true);
    assert.equal(importRounds(file, true).added, 0);
    changeReward(firstRound.id, 'physical-delivery', 'redeem', '', null);
    file.rounds[1] = { ...secondRound, studentId: second };
    assert.equal(importRounds(file, true).added, 1);
    const duplicate = importRounds(file, true);
    assert.equal(duplicate.added, 0);
    assert.ok(duplicate.rows.every(row => row.status === 'duplicate'));
    const conflict = importRounds({ ...file, rounds: [{ ...firstRound, prize: { ...actual, name: '不同奖品' } }] }, true);
    assert.match(conflict.rows[0].message!, /同一记录编号内容不同（奖品）/);
    const detail = getActivityDetail(activity.id);
    assert.equal(detail.activity.pool.prizes[0].name, pool.prizes[0].name);
    assert.equal(detail.rewards.find(reward => reward.studentId === first)?.state, 'redeemed');
    assert.equal(detail.rewards.find(reward => reward.studentId === second)?.prize.name, actual.name);
    assert.ok(rewardStore.rewards('student', first).length > 1);
  });
  runWithWorkspace(otherWorkspace, () => assert.throws(() => importRounds(file, true), /找不到这场活动/));
});

test('offline HTML embeds configuration as safe inert JSON and contains both script and style', () => {
  runWithWorkspace(workspace, () => {
    const activity = createActivity({ ...config, id: 'escaped', name: '</script><p>test</p>', source: 'offline' });
    const html = renderClassroomRewardsHtml(activity);
    assert.match(html, /<style>.+<\/style>/s);
    const embedded = html.match(/<script type="application\/json" id="qr-activity">(.*?)<\/script>/s)![1];
    assert.equal(JSON.parse(embedded).name, activity.name);
    assert.ok(!embedded.includes('</script>'));
  });
});
