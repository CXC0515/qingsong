// Workspace-local. Existing scores, prizes and classroom history are not replayed.
export const growthMigration = {
  version: 23,
  sql: `
    CREATE TABLE growth_activation (day TEXT NOT NULL);
    INSERT INTO growth_activation VALUES(date('now','+8 hours'));
    CREATE TABLE growth_seasons (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, classId TEXT NOT NULL REFERENCES classes(id),
      name TEXT NOT NULL, start TEXT NOT NULL, config TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1, snapshot TEXT
    );
    CREATE UNIQUE INDEX growth_active ON growth_seasons(owner,classId) WHERE snapshot IS NULL;
    CREATE TABLE growth_ledger (
      id TEXT PRIMARY KEY, season TEXT NOT NULL REFERENCES growth_seasons(id),
      student TEXT NOT NULL REFERENCES students(id), source TEXT NOT NULL, ref TEXT NOT NULL,
      label TEXT NOT NULL, amount INTEGER NOT NULL, rate INTEGER NOT NULL, created TEXT NOT NULL,
      UNIQUE(season,student,source,ref)
    );
    CREATE INDEX growth_student ON growth_ledger(season,student,created);
    CREATE VIEW growth_accounts AS SELECT season,student,sum(amount) balance,
      sum(CASE WHEN source='exchange' THEN 0 ELSE amount END) total
      FROM growth_ledger GROUP BY season,student;
    CREATE TABLE growth_operations (
      owner TEXT NOT NULL, id TEXT NOT NULL, request TEXT NOT NULL, created TEXT NOT NULL,
      PRIMARY KEY(owner,id)
    );
    CREATE TABLE growth_inventory (
      owner TEXT NOT NULL, prize TEXT NOT NULL, scope TEXT NOT NULL,
      stock INTEGER NOT NULL CHECK(stock>=0), PRIMARY KEY(owner,prize)
    );
    CREATE TABLE growth_stock_events (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, prize TEXT NOT NULL, delta INTEGER NOT NULL,
      reason TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE TABLE growth_orders (
      id TEXT PRIMARY KEY, season TEXT NOT NULL REFERENCES growth_seasons(id),
      student TEXT NOT NULL REFERENCES students(id), prize TEXT NOT NULL, name TEXT NOT NULL,
      kind TEXT NOT NULL, price INTEGER NOT NULL, created TEXT NOT NULL, used TEXT, held TEXT
    );
    CREATE INDEX growth_outstanding ON growth_orders(season,student,kind,used);
    CREATE TABLE growth_draws (
      activity TEXT PRIMARY KEY REFERENCES classroom_reward_activities(id),
      owner TEXT NOT NULL, tickets INTEGER NOT NULL, remaining TEXT NOT NULL
    );
  `,
};
