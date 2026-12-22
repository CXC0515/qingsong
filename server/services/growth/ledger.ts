import { randomUUID } from 'node:crypto';
import { defaults, type GrowthRules } from '../../../src/domain/growth';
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
) {
  db.prepare('INSERT INTO growth_ledger VALUES(?,?,?,?,?,?,?,?,?)').run(
    randomUUID(),
    season,
    student,
    source,
    ref,
    label,
    amount,
    rate,
    now(),
  );
}
export function behaviorPoints(e: BehaviorEvent) {
  if (e.targetId) {
    const old = db
      .prepare(
        `SELECT l.* FROM growth_ledger l JOIN growth_seasons s ON s.id=l.season
      WHERE source='behavior' AND ref=? AND s.snapshot IS NULL AND s.classId=? AND s.owner=?`,
      )
      .get(e.targetId, e.classId, owner()) as { season: string; amount: number; label: string };
    if (old) post(old.season, e.studentId, 'retract', e.targetId, '撤销' + old.label, -old.amount);
    return;
  }
  const season = current(e.classId);
  const score = (JSON.parse(season.config) as GrowthRules).scores[e.kind];
  if (e.occurredDate >= season.start && Number.isInteger(score) && score > 0)
    post(season.id, e.studentId, 'behavior', e.id, e.projectLabel || e.kind, score);
}

// Re-evaluate the effective first result, keeping the rate frozen even on a failed first attempt.
export function studyPoints(detail: TaskDetail, operation: string) {
  const { task, participants, events } = detail;
  const project = db.prepare('SELECT project_key FROM classroom_quick_rounds WHERE task_id=?').get(task.id) as {
    project_key: string;
  };
  if (!project) return;
  const season = current(task.classId);
  if (task.checkDate < season.start) return;
  const rate = (JSON.parse(season.config) as GrowthRules).scores[project.project_key] || 0;
  for (const e of events.filter((e) => e.operationId === operation && e.participantId)) {
    const p = participants.find((p) => p.id === e.participantId)!;
    const key = 'study:' + p.id;
    const prior = db
      .prepare(
        `SELECT l.season,l.rate,sum(l.amount) credited FROM growth_ledger l
      JOIN growth_seasons s ON s.id=l.season WHERE source=? AND s.classId=? AND s.owner=? AND s.snapshot IS NULL GROUP BY l.season`,
      )
      .get(key, task.classId, owner()) as { season: string; rate: number; credited: number };
    if (!prior && e.kind !== 'initial') continue;
    const score = prior?.rate ?? rate;
    const delta = (p.included && !p.exempt && p.firstResult === 'positive' ? score : 0) - (prior?.credited || 0);
    if (delta || !prior) post(prior?.season ?? season.id, p.studentId, key, e.id, task.name, delta, score);
  }
}
