-- Additive initial schema. Nothing here touches the legacy static site, which stores no server-side user data.
CREATE TABLE teams (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);

CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('rep','manager','trainer','leader','admin')),
  team_id TEXT REFERENCES teams(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','disabled')),
  password_hash TEXT, created_at INTEGER NOT NULL, last_seen_at INTEGER
);
CREATE INDEX idx_users_team ON users(team_id);

CREATE TABLE auth_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX idx_auth_sessions_user ON auth_sessions(user_id);
CREATE TABLE invites (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, used_at INTEGER);
CREATE TABLE rate_limits (key TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (key, bucket));

CREATE TABLE scenarios (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('appointment','objection')),
  title TEXT NOT NULL, summary TEXT NOT NULL, setup TEXT NOT NULL DEFAULT '',
  openers TEXT NOT NULL DEFAULT '[]', real_concerns TEXT NOT NULL DEFAULT '[]', archetypes TEXT NOT NULL DEFAULT '[]',
  is_money INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 100,
  updated_by TEXT, updated_at INTEGER NOT NULL
);

CREATE TABLE sims (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('appointment','objection','drill','delivery')),
  scenario_id TEXT, scenario_title TEXT NOT NULL, difficulty TEXT NOT NULL CHECK (difficulty IN ('beginner','intermediate','advanced')),
  persona TEXT NOT NULL, state TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','scored','too_short')),
  outcome TEXT, started_at INTEGER NOT NULL, ended_at INTEGER, seconds INTEGER,
  assignment_id TEXT, followup_note TEXT, busy_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_sims_user ON sims(user_id, started_at DESC);

CREATE TABLE turns (
  sim_id TEXT NOT NULL REFERENCES sims(id) ON DELETE CASCADE, seq INTEGER NOT NULL,
  speaker TEXT NOT NULL CHECK (speaker IN ('rep','homeowner','event')), text TEXT NOT NULL,
  input TEXT NOT NULL DEFAULT 'text', cut_off INTEGER NOT NULL DEFAULT 0,
  analysis TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (sim_id, seq)
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY, sim_id TEXT NOT NULL UNIQUE REFERENCES sims(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, mode TEXT NOT NULL, difficulty TEXT NOT NULL,
  overall INTEGER NOT NULL, detail TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX idx_reports_user ON reports(user_id, created_at DESC);
CREATE TABLE category_scores (report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE, user_id TEXT NOT NULL, category TEXT NOT NULL, score INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (report_id, category));
CREATE INDEX idx_category_scores_user ON category_scores(user_id, category, created_at DESC);
CREATE TABLE coach_notes (id TEXT PRIMARY KEY, report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE, author_id TEXT NOT NULL, author_name TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);

CREATE TABLE assignments (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('auto','manager','academy')), source_report_id TEXT, assigned_by TEXT,
  exercise_id TEXT NOT NULL, title TEXT NOT NULL, instructions TEXT NOT NULL, why TEXT NOT NULL DEFAULT '',
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 5),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  pass_score INTEGER NOT NULL, baseline INTEGER, best INTEGER, attempts INTEGER NOT NULL DEFAULT 0, seconds INTEGER NOT NULL DEFAULT 0,
  due_at INTEGER, created_at INTEGER NOT NULL, completed_at INTEGER
);
CREATE INDEX idx_assignments_user ON assignments(user_id, status);
CREATE TABLE assignment_attempts (id TEXT PRIMARY KEY, assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE, sim_id TEXT NOT NULL, score INTEGER NOT NULL, seconds INTEGER NOT NULL, detail TEXT NOT NULL, created_at INTEGER NOT NULL);

CREATE TABLE documents (
  id TEXT PRIMARY KEY, title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('training','homeowner_behavior','rubric','product','policy')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','archived')),
  body TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1, updated_by TEXT, updated_at INTEGER NOT NULL
);
CREATE TABLE document_versions (document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, version INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL, PRIMARY KEY (document_id, version));
CREATE VIRTUAL TABLE doc_chunks USING fts5(heading, body, document_id UNINDEXED, seq UNINDEXED, tokenize = 'porter unicode61');

CREATE TABLE paths (id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL, sort INTEGER NOT NULL, practice TEXT NOT NULL DEFAULT '{}', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE lessons (id TEXT PRIMARY KEY, path_id TEXT NOT NULL REFERENCES paths(id) ON DELETE CASCADE, title TEXT NOT NULL, sort INTEGER NOT NULL, body TEXT NOT NULL, video_url TEXT NOT NULL DEFAULT '');
CREATE TABLE quiz_questions (id TEXT PRIMARY KEY, path_id TEXT NOT NULL REFERENCES paths(id) ON DELETE CASCADE, sort INTEGER NOT NULL, prompt TEXT NOT NULL, options TEXT NOT NULL, answer INTEGER NOT NULL, why TEXT NOT NULL);
CREATE TABLE lesson_progress (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE, completed_at INTEGER NOT NULL, PRIMARY KEY (user_id, lesson_id));
CREATE TABLE quiz_attempts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, path_id TEXT NOT NULL, score INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE certifications (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, path_id TEXT NOT NULL REFERENCES paths(id) ON DELETE CASCADE, earned_at INTEGER NOT NULL, PRIMARY KEY (user_id, path_id));

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL);
CREATE TABLE ai_usage (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, sim_id TEXT, engine TEXT NOT NULL, model TEXT NOT NULL, input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, cache_read INTEGER NOT NULL DEFAULT 0, cache_write INTEGER NOT NULL DEFAULT 0, units REAL NOT NULL DEFAULT 0, cost_usd REAL NOT NULL, ms INTEGER NOT NULL, ok INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX idx_ai_usage_created ON ai_usage(created_at);
CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT, action TEXT NOT NULL, target TEXT, detail TEXT, created_at INTEGER NOT NULL);
