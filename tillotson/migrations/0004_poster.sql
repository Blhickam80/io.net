-- The still shown before a lesson video plays. Blank means the app picks one.
ALTER TABLE lessons ADD COLUMN poster_url TEXT NOT NULL DEFAULT '';
