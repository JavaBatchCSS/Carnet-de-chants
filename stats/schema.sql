CREATE TABLE IF NOT EXISTS votes (appareil TEXT NOT NULL, chant TEXT NOT NULL, niveau INTEGER NOT NULL, reseau TEXT NOT NULL, maj INTEGER NOT NULL, PRIMARY KEY (appareil, chant));
CREATE INDEX IF NOT EXISTS votes_reseau ON votes (reseau, maj);
CREATE INDEX IF NOT EXISTS votes_chant ON votes (chant, niveau, reseau);
