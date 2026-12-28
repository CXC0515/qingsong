/** @license SPDX-License-Identifier: Apache-2.0 */

import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { runRosterMigrations } from './rosterMigrations';

function removeRewardTables(database: Database.Database) {
  database.exec(`
    DROP TABLE growth_counts; DROP TABLE growth_hidden; DROP TABLE growth_policies; DROP TABLE growth_products; DROP TRIGGER growth_transfer; DROP TABLE growth_departures; DROP TABLE growth_rule_versions;
    DROP TABLE teaching_terms; DROP TABLE academic_terms; DROP TABLE term_transitions; DROP TABLE expired_rewards;
    DROP TABLE growth_draws; DROP TABLE growth_stock_events; DROP TABLE growth_inventory;
    DROP TABLE growth_orders; DROP TABLE growth_operations; DROP VIEW growth_accounts;
    DROP TABLE growth_ledger; DROP TABLE growth_seasons; DROP TABLE growth_activation;
    DROP TABLE classroom_reward_events;
    DROP TABLE classroom_rewards;
    DROP TABLE classroom_reward_rounds;
    DROP TABLE classroom_reward_activities;
    DROP TABLE classroom_reward_catalogue;
    DROP TABLE classroom_reward_packages;
  `);
}

test('migration 11 removes the obsolete class teacher column without losing classes', () => {
  const database = new Database(':memory:');
  database.exec(`
    CREATE TABLE classes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      grade TEXT NOT NULL,
      term TEXT NOT NULL,
      head_teacher TEXT NOT NULL,
      chinese_teacher TEXT NOT NULL,
      status TEXT NOT NULL
    );
    INSERT INTO classes VALUES ('class-1', '七年级 1 班', '七年级', '2026 秋季学期', '李老师', '旧任课教师', 'active');
    CREATE TABLE classroom_layouts (class_id TEXT PRIMARY KEY,row_count INTEGER,column_count INTEGER,updated_at TEXT);
    CREATE TABLE classroom_seats (class_id TEXT,seat_index INTEGER,student_id TEXT);
    CREATE TABLE class_memberships(class_id TEXT,student_id TEXT,student_no TEXT,status TEXT);
    PRAGMA user_version = 10;
  `);

  runRosterMigrations(database);

  const columns = database.prepare('PRAGMA table_info(classes)').all() as Array<{ name: string }>;
  assert.equal(columns.some(column => column.name === 'chinese_teacher'), false);
  assert.deepEqual(database.prepare('SELECT id, name, head_teacher FROM classes').get(), {
    id: 'class-1', name: '七年级 1 班', head_teacher: '李老师'
  });
  assert.equal(database.pragma('user_version', { simple: true }), 27);
  database.close();
});

test('migration 12 adds classroom task tables without changing roster and reopening is idempotent',()=>{
 const database=new Database(':memory:');database.pragma('foreign_keys=ON');runRosterMigrations(database);
 database.exec("INSERT INTO classes(id,name,grade,term,head_teacher,textbook_version,default_submit_time,status,created_at,updated_at) VALUES('class','班级','','','','','','active','now','now')");
 runRosterMigrations(database);
 assert.equal((database.prepare('SELECT COUNT(*) AS count FROM classes').get() as {count:number}).count,1);
 for(const name of ['classroom_tasks','classroom_task_participants','classroom_task_operations','classroom_task_events']) assert.equal((database.prepare('SELECT COUNT(*) AS count FROM '+name).get() as {count:number}).count,0);
 assert.equal(database.pragma('user_version',{simple:true}), 27);assert.deepEqual(database.pragma('foreign_key_check'),[]);database.close();
});


test('migration 15 upgrades v14 without rewriting existing projects, rounds or event JSON',()=>{
 const db=new Database(':memory:');db.pragma('foreign_keys=ON');runRosterMigrations(db);
 removeRewardTables(db);
 db.exec('DROP INDEX classroom_behavior_scope; DROP TABLE classroom_behavior_rounds; DROP TABLE classroom_lesson_rounds; DROP TABLE classroom_project_renames; DROP TABLE classroom_project_names; DROP TABLE assistant_schedule_proposals; DROP INDEX assistant_schedule_operations_scope; DROP TABLE assistant_schedule_operations; DROP TABLE workbench_shortcuts; PRAGMA user_version=14');
 db.exec("INSERT INTO classes(id,name,grade,term,head_teacher,textbook_version,default_submit_time,status,created_at,updated_at) VALUES('legacy-class','原班级','','','','','','active','now','now'); INSERT INTO students VALUES('legacy-student','原学生','male','good','{}','now','now'); INSERT INTO classroom_record_projects VALUES('legacy-project','study','原项目','completion','legacy-create','hash','now'); INSERT INTO classroom_tasks VALUES('legacy-task','legacy-class','{\"name\":\"原检查\"}'); INSERT INTO classroom_quick_rounds VALUES('legacy-class','legacy-project','2026-10-20',1,'legacy-task'); INSERT INTO classroom_behavior_events VALUES('legacy-event','legacy-op','hash','legacy-student','legacy-class',NULL,'2026-10-20','{\"projectLabel\":\"原表现\"}')");
 const tables=['classes','students','classroom_record_projects','classroom_tasks','classroom_quick_rounds','classroom_behavior_events'];
 const before=tables.map(table=>db.prepare('SELECT * FROM '+table).all());runRosterMigrations(db);runRosterMigrations(db);
 assert.deepEqual(tables.map(table=>db.prepare('SELECT * FROM '+table).all()),before);
 assert.equal(db.pragma('user_version',{simple:true}), 27);assert.deepEqual(db.pragma('foreign_key_check'),[]);assert.equal(db.pragma('integrity_check',{simple:true}),'ok');db.close();
});

test('v17 retains v16 roster and seats while extending the podium range',()=>{
 const db=new Database(':memory:');db.pragma('foreign_keys=ON');runRosterMigrations(db);
 removeRewardTables(db);
 db.exec("INSERT INTO classes(id,name,grade,term,head_teacher,textbook_version,default_submit_time,status,created_at,updated_at) VALUES('podium-class','原班','','','','','','active','now','now'); INSERT INTO students VALUES('podium-student','原学生','male','good','{}','now','now'); INSERT INTO classroom_layouts VALUES('podium-class',2,2,'now'); INSERT INTO class_memberships(id,class_id,student_id,student_no,status,joined_at) VALUES('m','podium-class','podium-student','1','active','now'); INSERT INTO classroom_seats VALUES('podium-class',0,'podium-student'); DROP TRIGGER classroom_seat_must_fit_layout; CREATE TRIGGER classroom_seat_must_fit_layout BEFORE INSERT ON classroom_seats WHEN NEW.seat_index>=4 BEGIN SELECT RAISE(ABORT,'CLASSROOM_SEAT_OUT_OF_RANGE'); END; DROP TABLE assistant_schedule_proposals; DROP INDEX assistant_schedule_operations_scope; DROP TABLE assistant_schedule_operations; DROP TABLE workbench_shortcuts; PRAGMA user_version=16;");
 const tables=['classes','students','class_memberships','classroom_layouts','classroom_seats'];
 const before=tables.map(t=>db.prepare('SELECT * FROM '+t).all());runRosterMigrations(db);runRosterMigrations(db);
 assert.deepEqual(tables.map(t=>db.prepare('SELECT * FROM '+t).all()),before);
 db.exec("DELETE FROM classroom_seats; INSERT INTO classroom_seats VALUES('podium-class',123,'podium-student');");
 assert.throws(()=>db.exec("DELETE FROM classroom_seats; INSERT INTO classroom_seats VALUES('podium-class',124,'podium-student');"),/OUT_OF_RANGE/);
 assert.equal(db.pragma('integrity_check',{simple:true}),'ok');assert.deepEqual(db.pragma('foreign_key_check'),[]);db.close();
});

test('v22 adds reward tables and preserves the v21 roster', () => {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  runRosterMigrations(db);
  removeRewardTables(db);
  db.pragma('user_version = 21');
  db.exec("INSERT INTO classes(id,name,grade,term,head_teacher,textbook_version,default_submit_time,status,created_at,updated_at) VALUES('legacy-class','原有班级','','','','','','active','now','now')");
  const before = db.prepare('SELECT * FROM classes').get();
  runRosterMigrations(db);
  runRosterMigrations(db);
  assert.deepEqual(db.prepare('SELECT * FROM classes').get(), before);
  assert.equal(db.pragma('user_version', { simple: true }), 27);
  assert.deepEqual(db.prepare('SELECT * FROM classroom_rewards').all(), []);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  db.close();
});

test('v27 preserves existing water, reversal and exchange rows and separates deductions from growth', () => {
  const db = new Database(':memory:');
  db.pragma('foreign_keys=ON');
  runRosterMigrations(db);
  db.exec(`
    ALTER TABLE growth_ledger DROP COLUMN operation;
    PRAGMA user_version=26;
    INSERT INTO classes(id,name,grade,term,head_teacher,textbook_version,default_submit_time,status,created_at,updated_at)
      VALUES('c','班级','','','','','','active','now','now');
    INSERT INTO students VALUES('p','同学','male','good','{}','now','now');
    INSERT INTO growth_seasons(id,owner,classId,name,config,start) VALUES('s','t','c','学期','{}','2026-09-01');
    INSERT INTO growth_ledger VALUES
      ('a','s','p','water','op','浇灌',5,5,'2026-09-01'),
      ('b','s','p','exchange','gift','兑换',-5,-5,'2026-09-02'),
      ('c','s','p','undo','a','撤销',-5,-5,'2026-09-03');
  `);
  const read = () => db.prepare('SELECT id,season,student,source,ref,label,amount,rate,created FROM growth_ledger ORDER BY rowid').all();
  const old = read();
  runRosterMigrations(db);
  runRosterMigrations(db);
  assert.deepEqual(read(), old);
  db.exec("INSERT INTO growth_ledger VALUES('d','s','p','manualDebit','op2','扣分',-2,-2,'2026-09-04',NULL)");
  assert.deepEqual(db.prepare('SELECT balance,total FROM growth_accounts').get(), { balance: -7, total: 0 });
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  db.close();
});
