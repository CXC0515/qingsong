// A teaching assignment belongs to the logged-in teacher. The class id stays stable.
export const calendarMigration = {
  version: 24,
  sql: `
CREATE TABLE academic_terms (
 owner TEXT NOT NULL, id TEXT NOT NULL, year INTEGER NOT NULL, half INTEGER NOT NULL,
 name TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL,
 PRIMARY KEY(owner,id), UNIQUE(owner,year,half)
);
CREATE TABLE teaching_terms (
 owner TEXT NOT NULL,classId TEXT NOT NULL REFERENCES classes(id),term TEXT NOT NULL,
 name TEXT NOT NULL,grade TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('active','archived','graduated')),
 PRIMARY KEY(owner,classId,term), FOREIGN KEY(owner,term) REFERENCES academic_terms(owner,id)
);
CREATE TABLE term_transitions(owner TEXT NOT NULL,id TEXT NOT NULL,request TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(owner,id));
CREATE TABLE growth_rule_versions(season TEXT NOT NULL REFERENCES growth_seasons(id),created TEXT NOT NULL,config TEXT NOT NULL,position INTEGER NOT NULL);
INSERT INTO growth_rule_versions SELECT id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),config,0 FROM growth_seasons WHERE snapshot IS NULL;
CREATE TRIGGER first_growth_rules AFTER INSERT ON growth_seasons BEGIN
 INSERT INTO growth_rule_versions VALUES(NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),NEW.config,0);
END;
CREATE TRIGGER next_growth_rules AFTER UPDATE OF config ON growth_seasons WHEN OLD.config<>NEW.config BEGIN
 INSERT INTO growth_rule_versions VALUES(NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),NEW.config,(SELECT count(*) FROM growth_ledger WHERE season=NEW.id));
END;
CREATE TABLE growth_departures(season TEXT NOT NULL REFERENCES growth_seasons(id),student TEXT NOT NULL,name TEXT NOT NULL,number TEXT NOT NULL,created TEXT NOT NULL,total INTEGER NOT NULL,balance INTEGER NOT NULL);
CREATE TRIGGER growth_transfer BEFORE UPDATE OF status ON class_memberships WHEN OLD.status IN ('active','suspended') AND NEW.status IN ('transferred','withdrawn') BEGIN
 INSERT INTO growth_departures SELECT s.id,OLD.student_id,p.name,OLD.student_no,strftime('%Y-%m-%dT%H:%M:%fZ','now'),coalesce(a.total,0),coalesce(a.balance,0)
 FROM growth_seasons s JOIN students p ON p.id=OLD.student_id LEFT JOIN growth_accounts a ON a.season=s.id AND a.student=OLD.student_id WHERE s.classId=OLD.class_id AND s.snapshot IS NULL;
END;
CREATE TABLE expired_rewards(id TEXT PRIMARY KEY REFERENCES classroom_rewards(round_id),closed TEXT NOT NULL);

`,
};
