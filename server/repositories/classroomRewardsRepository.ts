import { getWorkspaceContext } from '../context/workspaceContext';
import { getRosterDatabase } from '../database/rosterDatabase';
import type { Activity, Package, Pool, CataloguePrize, Reward, Round } from '../../src/domain/classroomRewards';

const db = getRosterDatabase();
const encode = JSON.stringify;
const parse = <T>(value: string): T => JSON.parse(value);

type ActivityRow = { snapshot_json: string; pending_json: string | null };
const toActivity = (row: ActivityRow): Activity => ({
  ...parse<Activity>(row.snapshot_json), pending: row.pending_json ? parse(row.pending_json) : null,
});

export const rewardStore = {
  transaction<T>(run: () => T) {
    getWorkspaceContext();
    return db.transaction(run).immediate();
  },
  packages(): Package[] {
    const owner = getWorkspaceContext().userId;
    const rows = db.prepare('SELECT id, name, pool_json, revision FROM classroom_reward_packages WHERE owner_id=? ORDER BY name, id')
      .all(owner) as Array<{ id: string; name: string; pool_json: string; revision: number }>;
    return rows.map(row => ({ id: row.id, name: row.name, pool: parse(row.pool_json), revision: row.revision }));
  },
  savePackage(owner: string, id: string, name: string, pool: Pool, revision: number) {
    if (revision === 0) return db.prepare('INSERT OR IGNORE INTO classroom_reward_packages VALUES (?, ?, ?, ?, 1)')
      .run(owner, id, name, encode(pool)).changes;
    return db.prepare(`UPDATE classroom_reward_packages SET name=?, pool_json=?, revision=revision+1
      WHERE owner_id=? AND id=? AND revision=?`).run(name, encode(pool), owner, id, revision).changes;
  },
  catalogue(): CataloguePrize[] {
    const rows = db.prepare('SELECT prize_json FROM classroom_reward_catalogue WHERE owner_id=? ORDER BY rowid')
      .all(getWorkspaceContext().userId) as Array<{ prize_json: string }>;
    return rows.map(row => parse(row.prize_json));
  },
  saveCatalogue(prize: CataloguePrize) {
    db.prepare(`INSERT INTO classroom_reward_catalogue VALUES (?, ?, ?)
      ON CONFLICT(owner_id, id) DO UPDATE SET prize_json=excluded.prize_json`)
      .run(getWorkspaceContext().userId, prize.id, encode(prize));
  },
  tracked(id:string) {
    return Boolean(db.prepare('SELECT 1 FROM growth_draws WHERE activity=? AND owner=?').get(id,getWorkspaceContext().userId))
  },
  activities(classId: string, from: string, to: string) {
    const rows = db.prepare(`SELECT a.snapshot_json, a.pending_json FROM classroom_reward_activities a
      WHERE a.owner_id=? AND (?='' OR a.class_id=?) AND a.activity_date BETWEEN ? AND ?
      AND (a.kit_id IS NULL OR EXISTS (SELECT 1 FROM classroom_reward_rounds r WHERE r.activity_id=a.id))
      ORDER BY a.activity_date DESC,a.rowid DESC`)
      .all(getWorkspaceContext().userId,classId, classId, from, to) as ActivityRow[];
    return rows.map(toActivity);
  },
  activity(id: string) {
    getWorkspaceContext();
    const row = db.prepare('SELECT snapshot_json,pending_json FROM classroom_reward_activities WHERE id=? AND owner_id=?').get(id,getWorkspaceContext().userId) as ActivityRow | undefined;
    return row && toActivity(row);
  },
  insertActivity(activity: Activity) {
    db.prepare(`INSERT INTO classroom_reward_activities (id,owner_id,class_id,activity_date,kit_id,snapshot_json)
      VALUES (?, ?, ?, ?, ?, ?)`)
      .run(activity.id, getWorkspaceContext().userId, activity.classId, activity.date, activity.kitId, encode(activity));
  },
  endActivity(activityId: string, endedAt: string) {
    db.prepare(`UPDATE classroom_reward_activities SET snapshot_json=json_set(snapshot_json, '$.endedAt', ?) WHERE id=?`)
      .run(endedAt, activityId);
  },
  setPending(activityId: string, value: Activity['pending']) {
    db.prepare('UPDATE classroom_reward_activities SET pending_json=? WHERE id=?').run(value ? encode(value) : null, activityId);
  },
  rounds(activityId: string): Round[] {
    const rows = db.prepare('SELECT snapshot_json FROM classroom_reward_rounds WHERE activity_id=? ORDER BY sequence')
      .all(activityId) as Array<{ snapshot_json: string }>;
    return rows.map(row => parse(row.snapshot_json));
  },
  round(id: string) {
    const row = db.prepare('SELECT activity_id,snapshot_json FROM classroom_reward_rounds WHERE id=?')
      .get(id) as { activity_id: string; snapshot_json: string } | undefined;
    return row && { activityId: row.activity_id, round: parse<Round>(row.snapshot_json) };
  },
  insertRound(activityId: string, round: Round) {
    db.prepare('INSERT INTO classroom_reward_rounds VALUES (?, ?, ?, ?)').run(round.id, activityId, round.sequence, encode(round));
    if (round.outcome === 'won') {
      db.prepare(`INSERT INTO classroom_rewards VALUES (?, ?, ?, ?, 'pending')`)
        .run(round.id, round.studentId, new Date().toISOString(), getWorkspaceContext().userId);
    }
  },
  rewards(field: 'activity' | 'student' | 'reward', id: string): Reward[] {
    getWorkspaceContext();
    const column = { activity: 'a.id', student: 'r.student_id', reward: 'r.round_id' }[field];
    const rows = db.prepare(`SELECT r.*, EXISTS(SELECT 1 FROM expired_rewards WHERE id=r.round_id) expired, a.snapshot_json AS activity_json, o.snapshot_json AS round_json,
      COALESCE((SELECT json_group_array(json_object('id',e.id,'action',e.action,'actor',e.actor,'at',e.occurred_at,'note',e.note)
      ORDER BY e.rowid) FROM classroom_reward_events e WHERE e.reward_id=r.round_id), '[]') AS events_json
      FROM classroom_rewards r JOIN classroom_reward_rounds o ON o.id=r.round_id
      JOIN classroom_reward_activities a ON a.id=o.activity_id WHERE a.owner_id=? AND ${column}=?
      ORDER BY json_extract(o.snapshot_json, '$.drawnAt') DESC, o.rowid DESC`).all(getWorkspaceContext().userId,id) as Array<{
        round_id: string; student_id: string; admitted_at: string; admitted_by: string; state: Reward['state'];expired:number;
        activity_json: string; round_json: string; events_json: string;
      }>;
    return rows.map(row => {
      const activity = parse<Activity>(row.activity_json);
      const round = parse<Round>(row.round_json);
      return {
        id: row.round_id, activityId: activity.id, activityName: activity.name, className: activity.className,
        studentId: row.student_id, studentName: activity.participants.find(student => student.id === row.student_id)!.name,
        prize: round.prize, drawnAt: round.drawnAt, admittedAt: row.admitted_at, admittedBy: row.admitted_by,
        state: row.state, ...(row.expired&&row.state==='pending'?{expired:true}:{}), events: parse(row.events_json),
      };
    });
  },
  event(id: string) {
    return db.prepare('SELECT reward_id AS rewardId, action, actor, note FROM classroom_reward_events WHERE id=?')
      .get(id) as { rewardId: string; action: string; actor: string; note: string } | undefined;
  },
  transition(rewardId: string, event: Reward['events'][number], state: Reward['state']) {
    db.prepare('UPDATE classroom_rewards SET state=? WHERE round_id=?').run(state, rewardId);
    db.prepare('INSERT INTO classroom_reward_events VALUES (?, ?, ?, ?, ?, ?)')
      .run(event.id, rewardId, event.action, event.actor, event.at, event.note);
  },
};
