-- Additive only. Nothing here changes or removes a rep's progress.
-- Two quick questions finish a lesson: [{prompt, options, answer, why}]
ALTER TABLE lessons ADD COLUMN checks TEXT NOT NULL DEFAULT '[]';
-- 1 once an administrator changes it, so built-in content updates leave it alone.
ALTER TABLE paths ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lessons ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quiz_questions ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
-- Built-in lessons and questions an administrator deleted, so an update doesn't bring them back.
CREATE TABLE content_removed (id TEXT PRIMARY KEY);
-- Which version of the built-in content this database holds.
CREATE TABLE content_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- What reps write in the workbook lessons. Only ever read back to the person who wrote it.
CREATE TABLE workbook_answers (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  field TEXT NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, lesson_id, field)
);
