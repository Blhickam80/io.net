-- Additive only. Typed answers from the 12 Objection Drills page, checked against that drill's steps.
CREATE TABLE drill_checks (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL, heard TEXT NOT NULL, said TEXT NOT NULL, result TEXT NOT NULL,
  hits INTEGER NOT NULL, steps INTEGER NOT NULL, passed INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE INDEX idx_drill_checks_user ON drill_checks(user_id, scenario_id, passed);
