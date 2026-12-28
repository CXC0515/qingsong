import { randomUUID } from 'node:crypto';
import { defaults, type Entry, type Policy } from '../../../src/domain/growth';
import type { BehaviorEvent } from '../../../src/domain/classroomBehavior';
import type { TaskDetail } from '../../../src/domain/classroomTasks';
import { getWorkspaceContext } from '../../context/workspaceContext';
import { getRosterDatabase } from '../../database/rosterDatabase';

export const db = getRosterDatabase();
export const owner = () => getWorkspaceContext().userId;
export const now = () => new Date().toISOString();
export const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
export class GrowthError extends Error {}
export function ensure(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new GrowthError(reason);
}
export type Season = {
  id: string;
  owner: string;
  classId: string;
  config: string;
  start: string;
  name: string;
  revision: number;
  snapshot: string | null;
};
export function newSeason(classId: string, name: string, config: string, start = today()) {
  db.prepare('INSERT INTO growth_seasons(id,owner,classId,name,config,start) VALUES(?,?,?,?,?,?)').run(
    randomUUID(),
    owner(),
    classId,
    name,
    config,
    start,
  );
}
export function current(classId: string): Season {
  const read = () =>
    db
      .prepare('SELECT * FROM growth_seasons WHERE owner=? AND classId=? AND snapshot IS NULL')
      .get(owner(), classId) as Season;
  const teaching = db
    .prepare('SELECT state FROM teaching_terms WHERE owner=? AND classId=? ORDER BY term DESC LIMIT 1')
    .get(owner(), classId) as { state: string };
  ensure(!teaching || teaching.state === 'active', '本班已归档，请先在学期管理恢复');
  const active = read();
  if (active) return active;
  const school = db.prepare('SELECT term FROM classes WHERE id=?').get(classId) as { term: string };
  ensure(school, '找不到班级');
  const { day } = db.prepare('SELECT day FROM growth_activation').get() as { day: string };
  newSeason(classId, school.term || '第一学期', JSON.stringify(defaults), day);
  return read();
}
export function post(
  season: string,
  student: string,
  source: string,
  ref: string,
  label: string,
  amount: number,
  rate = amount,
  operation: string | null = null,
  created = now(),
) {
  const id = randomUUID();
  db.prepare('INSERT INTO growth_ledger VALUES(?,?,?,?,?,?,?,?,?,?)').run(
    id,
    season,
    student,
    source,
    ref,
    label,
    amount,
    rate,
    created,
    operation,
  );
  return id;
}

export function policyFor(scope: string): Policy | undefined {
  const row = db.prepare('SELECT policy FROM growth_policies WHERE owner=? AND scope=?').get(owner(), scope) as
    | { policy: string }
    | undefined;
  return row && JSON.parse(row.policy);
}
export function hiddenProjects() {
  return (db.prepare('SELECT project FROM growth_hidden WHERE owner=?').all(owner()) as { project: string }[]).map(
    (r) => r.project,
  );
}
type Count = { project: string; valid: number; needed: number; points: number; batch: string | null };
// One row per first check or behavior. A batch ties each payout to the exact contributing records.
function countEvent(
  s: Season,
  student: string,
  project: string,
  event: string,
  valid: boolean,
  source: string,
  ref: string,
  label: string,
) {
  const previous = db.prepare('SELECT * FROM growth_counts WHERE season=? AND event=?').get(s.id, event) as
    | Count
    | undefined;
  if (previous) {
    if (!!previous.valid === valid || !previous.needed) return;
    project = previous.project;
    db.prepare('UPDATE growth_counts SET valid=? WHERE season=? AND event=?').run(+valid, s.id, event);
    if (!valid) {
      if (previous.batch) {
        const paid = db
          .prepare('SELECT amount FROM growth_ledger WHERE season=? AND id=?')
          .get(s.id, previous.batch) as { amount: number };
        db.prepare('UPDATE growth_counts SET batch=NULL WHERE season=? AND batch=?').run(s.id, previous.batch);
        post(s.id, student, source, ref, '撤销' + label, -paid.amount);
      }
      return;
    }
  }
  const policy = policyFor(s.classId) ?? policyFor('');
  const rule = policy?.items[project];
  const enabled = policy?.enabled && rule?.active && !hiddenProjects().includes(project);
  const needed = previous?.needed ?? (enabled ? rule.every : 0);
  const points = previous?.points ?? (enabled ? rule.points : 0);
  if (!previous)
    db.prepare('INSERT INTO growth_counts VALUES(?,?,?,?,?,?,?,NULL)').run(
      s.id,
      student,
      project,
      event,
      +valid,
      needed,
      points,
    );
  if (!valid || !needed) return;
  const waiting = db
    .prepare(
      'SELECT event FROM growth_counts WHERE season=? AND student=? AND project=? AND valid=1 AND batch IS NULL AND needed>0 ORDER BY rowid',
    )
    .all(s.id, student, project) as { event: string }[];
  const bind = db.prepare('UPDATE growth_counts SET batch=? WHERE season=? AND event=?');
  for (let i = 0; i + needed <= waiting.length; i += needed) {
    const batch = post(s.id, student, source, i ? ref + '-' + i : ref, label, points);
    for (const item of waiting.slice(i, i + needed)) bind.run(batch, s.id, item.event);
  }
}
export function behaviorPoints(e: BehaviorEvent) {
  const s = current(e.classId);
  if (e.occurredDate < s.start) return;
  if (e.targetId && !db.prepare('SELECT 1 FROM growth_counts WHERE season=? AND event=?').get(s.id, e.targetId)) {
    const old = db
      .prepare("SELECT amount,label FROM growth_ledger WHERE season=? AND source='behavior' AND ref=?")
      .get(s.id, e.targetId) as Entry | undefined;
    if (old) post(s.id, e.studentId, 'retract', e.targetId, '撤销' + old.label, -old.amount);
    return;
  }
  countEvent(
    s,
    e.studentId,
    e.kind,
    e.targetId ?? e.id,
    !e.targetId,
    e.targetId ? 'retract' : 'behavior',
    e.targetId ?? e.id,
    e.projectLabel || e.kind,
  );
}
export function studyPoints(detail: TaskDetail, operation: string) {
  const { task, participants, events } = detail;
  const quick = db.prepare('SELECT project_key FROM classroom_quick_rounds WHERE task_id=?').get(task.id) as
    | { project_key: string }
    | undefined;
  const project = quick?.project_key ?? task.rewardProject;
  const s = current(task.classId);
  if (task.checkDate < s.start) return;
  for (const e of events.filter((e) => e.operationId === operation && e.participantId)) {
    const p = participants.find((p) => p.id === e.participantId)!;
    const key = 'study:' + p.id;
    const valid = p.included && !p.exempt && p.firstResult === 'positive';
    if (!db.prepare('SELECT 1 FROM growth_counts WHERE season=? AND event=?').get(s.id, key)) {
      const legacy = db
        .prepare('SELECT rate,sum(amount) credited FROM growth_ledger WHERE season=? AND source=? GROUP BY source')
        .get(s.id, key) as { rate: number; credited: number } | undefined;
      if (legacy) {
        const delta = (valid ? legacy.rate : 0) - legacy.credited;
        if (delta) post(s.id, p.studentId, key, e.id, task.name, delta, legacy.rate);
        continue;
      }
      if (e.kind !== 'initial' || !project) continue;
    }
    countEvent(s, p.studentId, project ?? '', key, valid, key, e.id, task.name);
  }
}
