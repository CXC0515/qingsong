import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultPool, type Round } from '../../../src/domain/classroomRewards';
import { frames } from '../../../src/domain/growthFrames';
import { stageOf } from '../../../src/domain/growth';

const dir = mkdtempSync(path.join(tmpdir(), 'qs-growth-'));
process.env.APP_DATA_ROOT = dir;
const { runWithWorkspace, createWorkspaceContext } = await import('../../context/workspaceContext');
const { closeRosterDatabase } = await import('../../database/rosterDatabase');
const { createStudent, createClass } = await import('../../repositories/rosterRepository');
const { readGrowth, writeGrowth, writeSchema } = await import('./service');
const { changeTerm, restoreTerm } = await import('./calendar');
const { today, db } = await import('./ledger');
const { recordBehavior } = await import('../classroom/classroomBehaviorService');
const taskService = await import('../classroom/classroomTaskService');
const { readQuickContext, recordQuick, applyClassroomOperation } = await import('../classroom/classroomTaskService');
const { createActivity, drawOnline, finishOnline, importRounds } = await import('../classroom/classroomRewardsService');
after(() => {
  closeRosterDatabase();
  rmSync(dir, { recursive: true, force: true });
});
const policy = (key: string, every: number, points: number, scope = 'shared') => ({
  type: 'policy',
  scope,
  policy: { enabled: true, items: { [key]: { every, points, active: true } } },
});
const setup = () => {
  const school = createClass({ name: uuid(), grade: '三年级', term: '秋季', headTeacher: '老师', status: 'active' });
  const classId = school.id;
  const student = createStudent({ name: '学生', classId, studentNo: '01' }).id;
  const read = () => readGrowth(classId);
  const request = (command: unknown) => {
    const { season, revision } = read();
    return writeSchema.parse({ operationId: uuid(), season, revision, classId, command });
  };
  const run = (command: unknown) => writeGrowth(request(command));
  const water = (amount: number) => run({ type: 'water', ids: [student], amount, reason: '鼓励' });
  const ticket = () => run({ type: 'exchange', student, id: 'ticket', price: 5, name: '抽奖机会', immediate: false });
  return { classId, student, read, run, request, water, ticket };
};
function scenario(name: string, fn: (space: string) => void) {
  test(name, () => {
    const space = uuid();
    runWithWorkspace(createWorkspaceContext('teacher-first', space, 'teacher'), () => fn(space));
  });
}
scenario('启用日、表现重放、撤销负余额和跨教师隔离', (space) => {
  const { classId, student, read, water, ticket } = setup();
  writeGrowth(
    writeSchema.parse({
      operationId: uuid(),
      classId,
      revision: read().revision,
      season: read().season,
      command: policy('participation', 1, 1),
    }),
  );
  const event = {
    classId,
    studentId: student,
    kind: 'participation',
    note: '',
    operationId: uuid(),
    occurredDate: today(),
  };
  recordBehavior({ ...event, occurredDate: '2000-01-01', operationId: uuid() });
  assert.equal(read().entries.length, 0);
  const first = recordBehavior(event);
  recordBehavior(event);
  water(4);
  ticket();
  assert.equal(read().students[0].balance, 0);
  recordBehavior({ ...event, targetId: first.id, operationId: uuid() });
  assert.equal(read().students[0].balance, -1);
  water(3);
  assert.equal(read().students[0].balance, 2);
  runWithWorkspace(createWorkspaceContext('teacher-second', space, 'teacher'), () => {
    assert.equal(read().students[0].balance, 0);
    assert.equal(read().orders.length, 0);
  });
});
scenario('首次结果更正按原值计算，补测不奖励', () => {
  const { classId, student, read, run } = setup();
  const set = (rate: number) => run(policy('recitation', 1, rate));
  set(3);
  const q = { classId, projectKey: 'recitation', checkDate: today() };
  const quick = readQuickContext(q);
  const saved = recordQuick({
    ...q,
    round: 1,
    operationId: uuid(),
    contextToken: quick.contextToken,
    expectedMetadataVersion: 0,
    members: [{ studentId: student, expectedVersion: 0, result: 'negative' }],
  });
  const p = saved.detail.participants[0];
  const op = { participantId: p.id, reason: '纠错', result: 'positive' as const };
  const second = applyClassroomOperation(saved.taskId, {
    ...op,
    kind: 'retest',
    operationId: uuid(),
    expectedVersion: 1,
  });
  assert.equal(read().students[0].balance, 0);
  set(9);
  applyClassroomOperation(saved.taskId, {
    ...op,
    kind: 'retract',
    operationId: uuid(),
    expectedVersion: 2,
    targetEventId: second.detail.participants[0].currentEventId!,
  });
  applyClassroomOperation(saved.taskId, {
    ...op,
    kind: 'correct',
    operationId: uuid(),
    expectedVersion: 3,
    targetEventId: p.currentEventId!,
  });
  assert.equal(read().students[0].balance, 3);
});
scenario('七阶段、撤销、归档和跨学期旧请求', () => {
  const { read, run, water, request, classId } = setup();
  const rules = read().rules;
  assert.deepEqual(
    rules.levels.map((n) => stageOf(rules, n)),
    [0, 1, 2, 3, 4, 5, 6],
  );
  water(34);
  water(1);
  const old = read();
  const undo = request({ type: 'undo', id: old.entries[0].id });
  const plan = { year: 2026, half: 2 as const, start: '2027-02-01', end: '2027-06-30', selected: [classId], names: {} };
  const { token } = changeTerm(plan);
  changeTerm({ ...plan, token, operation: uuid() });
  assert.throws(() => writeGrowth(undo));
  assert.equal(read().students[0].total, 0);
  assert.equal(readGrowth(classId, old.season).students[0].total, 35);
});
scenario('共享库存、班级专属、最后一件、领取和幂等', () => {
  const a = setup(),
    b = setup();
  a.run({ type: 'product', drawable: true, price: 5, name: '钢笔', amount: 1, kind: 'physical', exclusive: false });
  const id = a.read().gifts[0].id;
  assert.equal(b.read().gifts[0].price, 5);
  const buy = { type: 'exchange', id, name: '钢笔', price: 5, immediate: false };
  a.water(10);
  b.water(10);
  const req = a.request({ ...buy, student: a.student });
  writeGrowth(req);
  writeGrowth(req);
  assert.throws(() => b.run({ ...buy, student: b.student }));
  assert.equal(b.read().students[0].balance, 10);
  assert.equal(a.read().orders.length, 1);
  a.run({ type: 'receive', draw: false, ids: [a.read().orders[0].id] });
  assert.equal(b.read().gifts[0].stock, 0);
  assert.equal(a.read().students[0].balance, 5);
  a.run({ type: 'stock', id, amount: 1, expected: 0 });
  a.run({ type: 'product', id, kind: 'physical', name: '钢笔', amount: 0, price: 5, exclusive: true, drawable: true });
  assert.equal(
    b.read().gifts.some((g) => g.id === id),
    false,
  );
});
for (const source of ['online', 'offline'] as const)
  scenario(source + ' 抽奖预留、释放和结算', () => {
    const { read, water, ticket, classId, student, run } = setup();
    water(15);
    ticket();
    ticket();
    const prize = { id: 'pen', kind: 'physical' as const, name: '笔', tier: 'gold' as const };
    const activity = createActivity({
      classId,
      participantIds: [student],
      name: '本场',
      id: uuid(),
      date: today(),
      source,
      game: 'wheel',
      reason: '',
      passes: 2,
      useTickets: true,
      pool: { ...defaultPool(), prizes: [{ ...prize, quantity: 2 }] },
    });
    if (source === 'online') {
      const id = uuid();
      drawOnline(activity.id, id, 0);
      assert.equal(read().students[0].tickets, 1);
      finishOnline(activity.id, id, true);
      assert.equal(read().students[0].tickets, 2);
      assert.equal(read().gifts[0].stock, 2);
      const next = uuid();
      drawOnline(activity.id, next, 1);
      finishOnline(activity.id, next, false);
      finishOnline(activity.id, next, false);
    } else {
      assert.equal(read().students[0].tickets, 0);
      const r: Round = {
        id: uuid(),
        studentId: student,
        sequence: 1,
        prize,
        drawnAt: new Date().toISOString(),
        resolvedAt: new Date().toISOString(),
        outcome: 'won',
      };
      const file = {
        activityId: activity.id,
        classId,
        kitId: activity.kitId!,
        game: activity.game,
        rounds: [r],
        format: 'qingsong-classroom-rewards',
        version: 1,
        exportedAt: r.drawnAt,
      } as const;
      for (let i = 0; i < 2; i++) importRounds({ ...file, rounds: [r] }, true);
      run({ type: 'close', id: activity.id });
    }
    assert.equal(read().gifts[0].stock, 1);
    assert.equal(read().students[0].tickets, 1);
    assert.deepEqual(db.pragma('foreign_key_check'), []);
  });
scenario('已兑换最后一件后不再允许抽中，撤销浇灌后负数自动抵扣', () => {
  const { read, water, classId, student, run } = setup();
  const prize = { id: 'last', kind: 'physical' as const, name: '最后一支笔', tier: 'gold' as const };
  const a = createActivity({
    classId,
    participantIds: [student],
    name: '本场',
    id: uuid(),
    date: today(),
    source: 'online',
    game: 'wheel',
    reason: '',
    passes: 1,
    pool: { ...defaultPool(), prizes: [{ ...prize, quantity: 1 }] },
  });
  run({
    type: 'product',
    id: 'last',
    name: prize.name,
    kind: 'physical',
    exclusive: false,
    drawable: true,
    amount: 0,
    price: 5,
  });
  water(3);
  water(2);
  const original = read().entries[0];
  run({ type: 'exchange', student, id: 'last', name: prize.name, price: 5, immediate: true });
  assert.throws(() => drawOnline(a.id, uuid(), 0), /库存不足/);
  run({ type: 'undo', id: original.id });
  assert.equal(read().students[0].balance, -2);
  water(3);
  assert.equal(read().students[0].balance, 1);
  assert.equal(read().gifts[0].stock, 0);
});
scenario('统一换期、数据变化、重试、电子券失效、实物保留和恢复', (space) => {
  const a = setup(),
    b = setup();
  a.water(30);
  a.ticket();
  for (const kind of ['voucher', 'physical'] as const) {
    a.run({ type: 'product', drawable: true, price: 5, name: kind, kind, amount: 1, exclusive: false });
    const gift = a.read().gifts.find((x) => x.name === kind)!;
    a.run({ type: 'exchange', id: gift.id, name: gift.name, price: 5, immediate: false, student: a.student });
  }
  const plan = {
    year: 2026,
    half: 2 as const,
    start: '2027-02-01',
    end: '2027-06-30',
    selected: [a.classId],
    names: {},
  };
  const old = changeTerm(plan);
  a.water(2);
  assert.throws(() => changeTerm({ ...plan, operation: uuid(), token: old.token }), /预览/);
  const request = { ...plan, operation: uuid(), token: changeTerm(plan).token };
  assert.deepEqual(changeTerm(request), changeTerm(request));
  const view = a.read();
  assert.equal(view.students[0].tickets, 0);
  assert.equal(view.students[0].balance, 0);
  const receive = (kind: string) =>
    a.run({ type: 'receive', ids: [view.orders.find((o) => o.kind === kind)!.id], draw: false });
  assert.throws(() => receive('voucher'));
  receive('physical');
  assert.throws(b.read);
  restoreTerm(b.classId);
  assert.equal(b.read().students[0].total, 0);
  const second = { ...plan, year: 2027, half: 1 as const, start: '2027-09-01', end: '2028-01-01' };
  assert.equal(changeTerm(second).rows[0].grade, '四年级');
  runWithWorkspace(createWorkspaceContext('teacher-other', space, 'teacher'), () =>
    assert.equal(a.read().history.length, 0),
  );
});
scenario('转班封存旧树，新班从零开始，已转出学生不能再浇灌', () => {
  const a = setup(),
    b = setup();
  a.water(7);
  const { student } = a;
  const change = db.transaction(() => {
    db.prepare("UPDATE class_memberships SET status='transferred',left_at=? WHERE student_id=?").run(
      new Date().toISOString(),
      student,
    );
    db.prepare(
      "INSERT INTO class_memberships(id,student_id,class_id,student_no,status,joined_at) VALUES(?,?,?,'02','active',?)",
    ).run(uuid(), student, b.classId, new Date().toISOString());
  });
  change();
  assert.equal(a.read().departures?.[0].total, 7);
  assert.equal(b.read().students.find((s) => s.id === student)?.balance, 0);
  assert.throws(() => a.water(1));
});
scenario('升年级、毕业、旧日期不可写、恢复不重开原账', () => {
  const a = setup(),
    b = setup();
  db.prepare("UPDATE classes SET grade='七年级',term='2026 秋季',name='七年级二班' WHERE id=?").run(a.classId);
  db.prepare("UPDATE classes SET grade='九年级',term='2026 秋季' WHERE id=?").run(b.classId);
  const plan = {
    year: 2027,
    half: 1 as const,
    start: '2027-09-01',
    end: '2028-01-31',
    selected: [a.classId, b.classId],
    names: {},
  };
  const { rows, token } = changeTerm(plan);
  assert.equal(rows[0].name, '八年级二班');
  assert.equal(rows[1].state, 'graduated');
  changeTerm({ ...plan, operation: uuid(), token });
  assert.throws(() => restoreTerm(b.classId));
  assert.throws(() =>
    recordBehavior({
      classId: a.classId,
      studentId: a.student,
      kind: 'participation',
      note: '',
      operationId: uuid(),
      occurredDate: '2026-12-15',
    }),
  );
  assert.equal(a.read().entries.length, 0);
});
scenario('回放沿用固定座位，兑换只扣余额，规则变化按发生顺序，读取不产生流水', () => {
  const a = setup();
  a.water(6);
  a.ticket();
  a.run({ type: 'settings', rules: { ...a.read().rules, levels: [0, 1, 7, 15, 35, 70, 120] } });
  const before = a.read();
  const replay = frames(before);
  assert.equal(replay.length, 4);
  assert.equal(replay[2].students[0].total, 6);
  assert.equal(replay[2].students[0].balance, 1);
  assert.equal(stageOf(replay[2].rules, 6), 2);
  assert.equal(stageOf(replay[3].rules, 6), 1);
  assert.deepEqual(a.read().entries, before.entries);
});
scenario('直接发放不扣积分，重复提交不多发，库存不足整批回滚', () => {
  const { classId, student, request, run, read } = setup();
  const other = createStudent({ name: '学生乙', classId, studentNo: '02' }).id;
  run({ type: 'product', drawable: true, price: 5, name: '笔', kind: 'physical', amount: 2, exclusive: false });
  const grant = {
    type: 'grant',
    id: read().gifts[0].id,
    ids: [student, other, student],
    amount: 2,
    reason: '乐于助人',
  };
  assert.throws(() => run(grant));
  assert.equal(read().orders.length, 0);
  const req = request({ ...grant, amount: 1 });
  writeGrowth(req);
  writeGrowth(req);
  assert.equal(read().gifts[0].stock, 0);
  assert.equal(read().orders.length, 2);
  assert.equal(read().orders[0].grantReason, grant.reason);
  run({ ...grant, id: 'ticket' });
  assert.deepEqual(
    read().students.map((s) => [s.balance, s.tickets]),
    [
      [0, 2],
      [0, 2],
    ],
  );
  run({ type: 'settings', rules: { ...read().rules, quick: [7, 9] } });
  assert.deepEqual(read().rules.quick, [7, 9]);
  const a = createActivity({
    classId,
    participantIds: [student],
    name: '额外',
    id: uuid(),
    date: today(),
    source: 'online',
    game: 'wheel',
    reason: '',
    passes: 1,
    useTickets: false,
    pool: { ...defaultPool(), prizes: [{ id: 'card', name: '卡', tier: 'common', quantity: 1, kind: 'voucher' }] },
  });
  const id = uuid();
  drawOnline(a.id, id, 0);
  finishOnline(a.id, id, false);
  assert.equal(read().students[0].tickets, 2);
  const win = read().orders.find((o) => o.activity === a.id)!;
  assert.ok(win.created);
  assert.equal(win.used, null);
  run({ type: 'receive', ids: [win.id], draw: true });
  assert.equal(
    read().orders.find((o) => o.id === win.id)?.used,
    (
      db.prepare('SELECT occurred_at FROM classroom_reward_events WHERE reward_id=?').get(win.id) as {
        occurred_at: string;
      }
    ).occurred_at,
  );
});
scenario('默认关闭、共享和独立、改规则后按下一次结算、撤回可恢复进度', () => {
  const a = setup(),
    b = setup();
  const log = (t: typeof a, targetId?: string) =>
    recordBehavior({
      classId: t.classId,
      studentId: t.student,
      kind: 'participation',
      note: '',
      operationId: uuid(),
      occurredDate: today(),
      targetId,
    });
  log(a);
  assert.equal(a.read().students[0].balance, 0);
  a.run(policy('participation', 5, 2));
  for (let i = 0; i < 4; i++) log(a);
  b.run(policy('participation', 3, 2));
  assert.equal(a.read().students[0].balance, 0);
  log(a);
  assert.equal(a.read().students[0].balance, 2);
  const e = log(a);
  assert.equal(a.read().students[0].balance, 4);
  log(a, e.id);
  assert.equal(a.read().students[0].balance, 2);
  log(a);
  assert.equal(a.read().students[0].balance, 4);
  b.run(policy('participation', 1, 7, 'class'));
  log(b);
  assert.equal(b.read().students[0].balance, 7);
  log(a);
  assert.equal(a.read().students[0].balance, 4);
});
scenario('普通任务选择项目、隐藏恢复及首次达标', () => {
  const { classId, read, run } = setup();
  const { createClassroomTask, previewTaskCreation, hideProject } = taskService;
  run(policy('recitation', 1, 3));
  const data = { classId, name: '检查', mode: 'pass' as const, checkDate: today(), rewardProject: 'recitation' };
  hideProject('recitation', true);
  assert.throws(() => previewTaskCreation(data));
  hideProject('recitation', false);
  const preview = previewTaskCreation(data);
  const task = createClassroomTask({ ...data, operationId: uuid(), previewToken: preview.previewToken });
  applyClassroomOperation(task.task.id, {
    operationId: uuid(),
    kind: 'initial',
    expectedVersion: 0,
    participantId: task.participants[0].id,
    expectedMetadataVersion: 0,
    result: 'positive',
  });
  assert.equal(read().students[0].balance, 3);
});
scenario('7 分可兑换、库存不足不改变松果门槛、归档和抽奖共用奖品状态', () => {
  const { student, classId, water, read, run } = setup();
  const create = {
    type: 'product',
    kind: 'physical',
    name: '铅笔',
    amount: 1,
    drawable: true,
    exclusive: false,
    price: 7,
  };
  run(create);
  water(12);
  const id = read().gifts[0].id;
  const buy = { type: 'exchange', student, id, name: '铅笔', price: 7, immediate: false };
  assert.throws(() => run({ ...buy, price: 5 }));
  run(buy);
  assert.equal(read().students[0].balance, 5);
  assert.equal(read().gifts[0].stock, 0);
  assert.equal(read().rules.costs[0], 5);
  run({ type: 'stock', id, expected: 0, amount: 2 });
  assert.throws(() => run({ type: 'stock', id, expected: 0, amount: 2 }));
  run({ type: 'archive', id, archived: true });
  const draw = () =>
    createActivity({
      classId,
      participantIds: [student],
      name: '抽奖',
      id: uuid(),
      date: today(),
      source: 'online',
      game: 'wheel',
      reason: '',
      passes: 1,
      pool: { ...defaultPool(), prizes: [{ id, name: '铅笔', tier: 'common', kind: 'physical', quantity: 1 }] },
    });
  assert.throws(draw);
  run({ type: 'receive', ids: [read().orders[0].id], draw: false });
  run({ type: 'archive', id, archived: false });
  run({ ...create, id, drawable: false });
  assert.throws(draw);
  run({ ...create, id });
  draw();
  assert.equal(read().gifts[0].stock, 2);
  assert.throws(() => run({ type: 'archive', id: 'ticket', archived: true }));
});
scenario('自定义项目归档保留规则，学期内累计不跨期', () => {
  const a = setup();
  const custom = taskService.createRecordProject({
    operationId: uuid(),
    category: 'behavior',
    mode: 'event',
    name: '主动帮忙',
  });
  const log = (date = today()) =>
    recordBehavior({
      classId: a.classId,
      studentId: a.student,
      kind: custom.key,
      note: '',
      operationId: uuid(),
      occurredDate: date,
    });
  assert.ok(a.read().projects.some((p) => p.key === custom.key));
  a.run(policy(custom.key, 2, 7));
  log();
  taskService.hideProject(custom.key, true);
  assert.throws(() => log());
  taskService.hideProject(custom.key, false);
  log();
  assert.equal(a.read().students[0].balance, 7);
  log();
  const plan = {
    year: 2026,
    half: 2 as const,
    start: '2027-02-01',
    end: '2027-07-01',
    selected: [a.classId],
    names: {},
  };
  const { token } = changeTerm(plan);
  changeTerm({ ...plan, token, operation: uuid() });
  log('2027-02-02');
  assert.equal(a.read().students[0].balance, 0);
  log('2027-02-02');
  assert.equal(a.read().students[0].balance, 7);
});

scenario('42 人历史批次先撤 2 人，再整批撤回，重试不重复记账', () => {
  const { classId, student, run, read, request } = setup();
  const ids = [
    student,
    ...Array.from({ length: 41 }, (_, i) => createStudent({ classId, name: '同学' + i, studentNo: String(i + 2) }).id),
  ];
  const batch = request({ type: 'water', ids, amount: 2, reason: '全班' });
  writeGrowth(batch);
  db.prepare('UPDATE growth_ledger SET operation=NULL WHERE season=?').run(batch.season);
  const rows = read().entries;
  assert.equal(rows.length, 42);
  for (const e of rows.slice(0, 2)) run({ type: 'undo', id: e.id });
  const undo = request({ type: 'undoBatch', batch: batch.operationId, head: read().entries[0].id });
  writeGrowth(undo);
  writeGrowth(undo);
  const v = read();
  assert.equal(v.entries.filter((e) => e.operation === undo.operationId).length, 40);
  assert.ok(v.students.every((p) => !p.balance && !p.total));
  assert.throws(() => run({ ...undo.command, head: v.entries[0].id }));
  assert.throws(() => run({ type: 'undo', id: rows[2].id }));
});

scenario('恢复 100 次误操作，保留课堂、兑换和机会，撤销恢复后仍可单笔撤销', () => {
  const { classId, student, read, run, request, water, ticket } = setup();
  run(policy('participation', 1, 2));
  recordBehavior({
    classId,
    studentId: student,
    kind: 'participation',
    note: '',
    operationId: uuid(),
    occurredDate: today(),
  });
  for (let i = 0; i < 100; i++) water(1);
  ticket();
  run({ type: 'deduct', student, amount: 2 });
  const v = read();
  assert.equal(v.students[0].balance, 95);
  assert.equal(v.students[0].total, 102);
  const cutoff = today() + 'T00:00:00+08:00';
  const restore = request({ type: 'restore', head: v.entries[0].id, cutoff: new Date(cutoff).toISOString() });
  writeGrowth(restore);
  writeGrowth(restore);
  const restored = read();
  assert.deepEqual(restored.students[0], { ...v.students[0], balance: -3, total: 2, tickets: 1 });
  assert.deepEqual(restored.orders, v.orders);
  assert.equal(restored.entries.filter((e) => e.operation === restore.operationId).length, 101);
  run({ type: 'revert', operation: restore.operationId, head: restored.entries[0].id });
  assert.deepEqual(read().students, v.students);
  run({ type: 'undo', id: v.entries[0].id });
  assert.equal(read().students[0].balance, 97);
  assert.equal(read().students[0].total, 102);
  assert.equal(frames(read()).at(-1)?.students[0].total, 102);
  assert.throws(() => run({ type: 'revert', operation: restore.operationId, head: read().entries[0].id }));
});

scenario('指定时间和学生恢复可还原已撤销浇灌，旧预览拒绝写入', () => {
  const { student, classId, read, run, water } = setup();
  const second = createStudent({ name: '同学', classId, studentNo: '02' }).id;
  water(7);
  const original = read().entries[0];
  db.prepare('UPDATE growth_ledger SET created=? WHERE id=?').run('2020-01-01T00:00:00.000Z', original.id);
  run({ type: 'undo', id: original.id });
  const restore = { type: 'restore', student, cutoff: '2020-01-01T00:01:00.000Z', head: read().entries[0].id };
  run({ type: 'deduct', student: second, amount: 1 });
  assert.throws(() => run(restore), /积分已变化/);
  run({ ...restore, head: read().entries[0].id });
  assert.deepEqual(
    read().students.map((p) => [p.balance, p.total]),
    [
      [7, 7],
      [-1, 0],
    ],
  );
  run({ type: 'undo', id: original.id });
  assert.equal(read().students[0].balance, 0);
  run({ type: 'settings', rules: { ...read().rules, deductions: [1, 2, 4, 6, 9] } });
  assert.deepEqual(read().rules.deductions, [1, 2, 4, 6, 9]);
});
