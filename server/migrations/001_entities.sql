-- Cat Music 1.0.3 — entity model (artists, albums, tracks, track_artists, playlists, users, audio_assets).
-- Non-destructive: only CREATE ... IF NOT EXISTS. Existing tables (catmusic_kv, schema_migrations) are kept.

CREATE TABLE IF NOT EXISTS schema_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS artists (
  id text PRIMARY KEY,
  name text NOT NULL,
  artwork text NOT NULL DEFAULT '',
  genre text NOT NULL DEFAULT '',
  biography text,
  source text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS albums (
  id text PRIMARY KEY,
  title text NOT NULL,
  artist text NOT NULL DEFAULT '',
  artist_id text REFERENCES artists(id) ON DELETE SET NULL,
  artwork text NOT NULL DEFAULT '',
  release_date text,
  album_type text NOT NULL DEFAULT 'album',
  track_count integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS albums_artist_idx ON albums (artist_id);

CREATE TABLE IF NOT EXISTS tracks (
  id text PRIMARY KEY,
  title text NOT NULL,
  artist text NOT NULL DEFAULT '',
  album text NOT NULL DEFAULT '',
  album_id text REFERENCES albums(id) ON DELETE SET NULL,
  artwork text NOT NULL DEFAULT '',
  duration integer NOT NULL DEFAULT 0,
  release_date text,
  explicit boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tracks_album_idx ON tracks (album_id);

CREATE TABLE IF NOT EXISTS track_artists (
  track_id text NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  artist_id text NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'primary',
  PRIMARY KEY (track_id, artist_id)
);

CREATE TABLE IF NOT EXISTS playlists (
  id text PRIMARY KEY,
  user_id text,
  name text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  username text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audio_assets (
  id text PRIMARY KEY,
  track_id text,
  source text NOT NULL,
  kind text NOT NULL, -- full | preview | local
  duration integer NOT NULL DEFAULT 0,
  quality text NOT NULL DEFAULT '',
  availability text NOT NULL DEFAULT 'available',
  license text NOT NULL DEFAULT '',
  playback_url text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catalog_entities (
  id text PRIMARY KEY,
  kind text NOT NULL,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
