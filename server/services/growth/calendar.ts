import { createHash } from 'node:crypto';
import { z } from 'zod';
import { listClasses, listStudents } from '../../repositories/rosterRepository';
import { current, db, ensure, newSeason, now, owner, today } from './ledger';
import { readGrowth } from './service';

const date = z
  .string()
  .regex(/^\d{4}-\d\d-\d\d$/)
  .refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d));
export const transition = z.object({
  year: z.number().int().min(2000).max(2200),
  half: z.union([z.literal(1), z.literal(2)]),
  start: date,
  end: date,
  selected: z.array(z.string().min(1)),
  names: z.record(z.string(), z.string().trim().min(1).max(100)).default({}),
  token: z.string().optional(),
  operation: z.string().uuid().optional(),
});
type Plan = z.infer<typeof transition>;
type Term = { id: string; year: number; half: 1 | 2; start: string; end: string; name: string };
const terms = () =>
  db.prepare('SELECT * FROM academic_terms WHERE owner=? ORDER BY year DESC,half DESC').all(owner()) as Term[];
export function calendar() {
  const history = db
    .prepare(
      "SELECT id,classId,name,json_extract(snapshot,'$.className') className FROM growth_seasons WHERE owner=? AND snapshot IS NOT NULL ORDER BY rowid DESC",
    )
    .all(owner());
  return { terms: terms(), history };
}
function gradeOf(grade: string, delta: number) {
  const grades = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级', '七年级', '八年级', '九年级'];
  const n = grades.indexOf(grade);
  return n < 0 ? grade : (grades[n + delta] ?? '毕业');
}
function forecast(input: Plan) {
  const { year, half, start, end, selected } = input;
  const latest = terms()[0];
  const term = {
    year,
    half,
    start,
    end,
    id: year + '-' + half,
    name: year + '—' + (year + 1) + ' 学年' + (half === 1 ? '上' : '下') + '学期',
  };
  ensure(start < end && +start.slice(0, 4) === year + half - 1 && +end.slice(0, 4) <= year + 1, '请核对学年、起止日期');
  ensure(!latest || (term.id > latest.id && start > latest.end), '目标学期须晚于已有学期，日期不能重叠');
  const classes = listClasses().filter((c) => c.status === 'active');
  ensure(
    selected.every((id) => classes.some((c) => c.id === id)),
    '班级列表已变化',
  );
  const seen = new Set<string>();
  const facts = classes.map((c) => {
    const prior = /^(\d{4}).*?(春|秋|上|下)/.exec(c.term);
    const base = prior ? Number(prior[1]) - (prior[2] === '春' ? 1 : 0) : year;
    if (prior)
      ensure(term.id > base + '-' + (['秋', '上'].includes(prior[2]) ? 1 : 2), '目标学期须晚于' + c.name + '当前学期');
    const grade = gradeOf(c.grade, year - base);
    const state = grade === '毕业' ? 'graduated' : selected.includes(c.id) ? 'active' : 'archived';
    const name =
      input.names[c.id] ??
      (grade === '毕业'
        ? c.name
        : c.name
            .replace(c.grade, grade)
            .replace(/^初[一二三]/, (old) =>
              grade.startsWith('七') ? '初一' : grade.startsWith('八') ? '初二' : grade.startsWith('九') ? '初三' : old,
            ));
    if (state === 'active') {
      ensure(!seen.has(name), '新学期班名重复，请修改');
      seen.add(name);
    }
    const s = db
      .prepare('SELECT * FROM growth_seasons WHERE owner=? AND classId=? AND snapshot IS NULL')
      .get(owner(), c.id) as { id: string; config: string; name: string; start: string } | undefined;
    const acts = db
      .prepare('SELECT * FROM classroom_reward_activities WHERE owner_id=? AND class_id=?')
      .all(owner(), c.id) as { id: string; pending_json: string; kit_id: string; snapshot_json: string }[];
    ensure(
      !acts.some((a) => a.pending_json || (a.kit_id && !JSON.parse(a.snapshot_json).endedAt)),
      c.name + '有未完成的抽奖或离线包，请先结算或关闭',
    );
    const view = s ? readGrowth(c.id) : null;
    const roster = listStudents(c.id);
    const schedule = db.prepare('SELECT day,period,title FROM schedule_items WHERE class_id=?').all(c.id);
    const tasks = db
      .prepare(
        "SELECT json_extract(data_json,'$.name') title,json_extract(data_json,'$.checkDate') date FROM classroom_tasks WHERE class_id=? AND json_extract(data_json,'$.checkDate')>=? AND json_extract(data_json,'$.checkDate')<? ORDER BY date",
      )
      .all(c.id, s?.start ?? '', start);
    const scores = roster.flatMap((p) =>
      p.homeworkHistory
        .filter((h) => h.date && h.date >= (s?.start ?? '') && h.date < start)
        .map((h) => ({ id: p.studentId, date: h.date, title: h.title, score: h.score, fullScore: h.fullScore })),
    );
    const expiring = view?.orders.filter((o) => !o.used && !o.expired && o.kind !== 'physical').length ?? 0;
    return {
      c,
      view,
      roster,
      acts,
      schedule,
      tasks,
      scores,
      row: {
        id: c.id,
        old: c.name,
        name,
        grade,
        state,
        count: c.studentCount,
        expiring,
        pending: view?.orders.filter((o) => !o.used && o.kind === 'physical').length ?? 0,
        term: c.term,
        headTeacher: c.headTeacher,
      },
    };
  });
  const token = createHash('sha256')
    .update(JSON.stringify([term, facts, latest]))
    .digest('hex');
  return { rows: facts.map((f) => f.row), token, term, facts };
}
export function changeTerm(input: Plan) {
  return db
    .transaction(() => {
      const request = JSON.stringify(input);
      if (input.operation) {
        const prev = db
          .prepare('SELECT * FROM term_transitions WHERE owner=? AND id=?')
          .get(owner(), input.operation) as { request: string; result: string };
        if (prev) {
          ensure(prev.request === request, '操作编号已使用');
          return JSON.parse(prev.result);
        }
      }
      const { rows, token, term, facts } = forecast(input);
      if (!input.operation) return { rows, token, term };
      ensure(input.token === token, '预览后班级或积分数据已变化，请重新预览');
      db.prepare('INSERT INTO academic_terms VALUES(?,?,?,?,?,?,?)').run(
        owner(),
        term.id,
        term.year,
        term.half,
        term.name,
        term.start,
        term.end,
      );
      for (const { c, row, view, acts, schedule, roster, tasks, scores } of facts) {
        const s = current(c.id),
          v = view ?? readGrowth(c.id);
        const closed = now();
        for (const a of acts) {
          const data = JSON.parse(a.snapshot_json);
          if (!data.endedAt)
            db.prepare('UPDATE classroom_reward_activities SET snapshot_json=? WHERE id=?').run(
              JSON.stringify({ ...data, endedAt: closed }),
              a.id,
            );
        }
        const orders = v.orders
          .filter((o) => o.season === s.id || (o.activity && o.created >= s.start))
          .map((o) => ({ ...o, expired: !o.used && o.kind !== 'physical' }));
        for (const o of v.orders)
          if (o.activity && o.kind !== 'physical')
            db.prepare('INSERT OR IGNORE INTO expired_rewards VALUES(?,?)').run(o.id, closed);
        const snap = {
          className: c.name,
          grade: c.grade,
          headTeacher: c.headTeacher,
          closed,
          students: v.students.map((p) => ({ ...p, tickets: 0 })),
          layout: v.layout,
          orders,
          schedule,
          tasks,
          scores,
          members: roster.map((p) => ({
            id: p.studentId,
            name: p.name,
            number: p.studentNo,
            roles: p.committeeRoleIds,
            status: p.enrollmentStatus,
          })),
        };
        db.prepare('UPDATE growth_seasons SET snapshot=? WHERE id=?').run(JSON.stringify(snap), s.id);
        db.prepare('INSERT INTO teaching_terms VALUES(?,?,?,?,?,?)').run(
          owner(),
          c.id,
          term.id,
          row.name,
          row.grade,
          row.state,
        );
        if (row.state === 'active') newSeason(c.id, term.name, s.config, term.start);
      }
      const result = { rows, term, token };
      db.prepare('INSERT INTO term_transitions VALUES(?,?,?,?)').run(
        owner(),
        input.operation,
        request,
        JSON.stringify(result),
      );
      return result;
    })
    .immediate();
}
export function restoreTerm(id: string) {
  db.transaction(() => {
    const term = terms()[0];
    ensure(term, '请先设置学期');
    const old = db
      .prepare(
        'SELECT t.*,a.year FROM teaching_terms t JOIN academic_terms a ON t.term=a.id AND t.owner=a.owner WHERE t.owner=? AND classId=? ORDER BY term DESC LIMIT 1',
      )
      .get(owner(), id) as { state: string; grade: string; year: number; name: string };
    ensure(old?.state === 'archived', '只能恢复已结束任教的班级');
    const grade = gradeOf(old.grade, term.year - old.year);
    ensure(grade !== '毕业', '已到毕业年级，请核对班级');
    const name = old.name.replace(old.grade, grade);
    ensure(!listClasses().some((c) => c.status === 'active' && c.name === name), '当前学期已有同名班级');
    db.prepare("INSERT OR REPLACE INTO teaching_terms VALUES(?,?,?,?,?,'active')").run(
      owner(),
      id,
      term.id,
      name,
      grade,
    );
    const prev = db
      .prepare('SELECT config FROM growth_seasons WHERE owner=? AND classId=? ORDER BY rowid DESC LIMIT 1')
      .get(owner(), id) as { config: string };
    newSeason(id, term.name, prev.config, term.start);
  }).immediate();
}
