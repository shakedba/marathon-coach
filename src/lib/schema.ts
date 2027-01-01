// Postgres schema, applied automatically (idempotent) on first DB use.
export const SCHEMA = `
-- marathon-coach schema (Postgres / Neon). Safe to run repeatedly.
CREATE TABLE IF NOT EXISTS kv (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activities (
  id text PRIMARY KEY,                 -- "garmin:123" / "strava:456"
  source text NOT NULL,
  start_local text NOT NULL,           -- local wall-clock ISO, no timezone conversion
  date date NOT NULL,
  sport text NOT NULL,
  name text,
  distance_m double precision NOT NULL DEFAULT 0,
  moving_s integer NOT NULL DEFAULT 0,
  avg_hr double precision,
  max_hr double precision,
  elev_gain double precision,
  is_race boolean NOT NULL DEFAULT false,
  laps jsonb,                          -- per-lap distance/time/HR only (no GPS stored)
  duplicate_of text                    -- strava copy of a garmin activity
);
CREATE INDEX IF NOT EXISTS activities_date ON activities (date);

CREATE TABLE IF NOT EXISTS wellness (
  date date PRIMARY KEY,
  hrv_avg double precision,
  hrv_status text,
  sleep_score double precision,
  body_battery_high double precision,
  readiness double precision,
  resting_hr double precision,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS overrides (
  date date PRIMARY KEY,
  workout jsonb NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS day_status (
  date date PRIMARY KEY,
  status text NOT NULL,                -- done | skipped
  reason text,                         -- time | tired | ill | fever | niggle | rain | heat | wind | weather | other (note = free text)
  feel integer,
  note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS proposals (
  id serial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  week_start date NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' -- pending | accepted | rejected
);

CREATE TABLE IF NOT EXISTS locks (
  name text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS garmin_pushes (
  date date PRIMARY KEY,
  workout_id bigint NOT NULL,
  plan_hash text NOT NULL,
  pushed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS extra_status (
  date date NOT NULL,
  kind text NOT NULL,                  -- strength | mobility
  status text NOT NULL,                -- done | skipped | partial (strength only)
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (date, kind)
);

CREATE TABLE IF NOT EXISTS garmin_extra_pushes (
  date date NOT NULL,
  kind text NOT NULL,
  workout_id bigint NOT NULL,
  plan_hash text NOT NULL,
  pushed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (date, kind)
);

-- TRX workouts done in the app (summary + session RPE only)
CREATE TABLE IF NOT EXISTS trx_log (
  id serial PRIMARY KEY,
  date date NOT NULL,
  session text NOT NULL,               -- full | light | upper | custom
  exercises integer NOT NULL,
  rounds integer NOT NULL,
  work integer NOT NULL,               -- seconds per exercise
  rest integer NOT NULL,
  minutes integer NOT NULL,
  rpe integer,                         -- 1-10, null = not rated
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trx_log_date ON trx_log (date);
-- Start time and exercise list (for sending the workout to Garmin / Strava) and the ids it got there.
ALTER TABLE trx_log ADD COLUMN IF NOT EXISTS start_local text;
ALTER TABLE trx_log ADD COLUMN IF NOT EXISTS ex_ids jsonb;
ALTER TABLE trx_log ADD COLUMN IF NOT EXISTS garmin_id text;
ALTER TABLE trx_log ADD COLUMN IF NOT EXISTS strava_id text;
-- Stopped early (18 Dec 2026): {pct, round, plannedMinutes, reason}; null = finished. minutes is then the time actually done.
ALTER TABLE trx_log ADD COLUMN IF NOT EXISTS stopped jsonb;
-- An own workout as it was done: {name, items: [{ex, sec?|reps?}]}; null = a built-in one (or logged before 1 Jan 2027).
ALTER TABLE trx_log ADD COLUMN IF NOT EXISTS workout jsonb;

-- Garmin load (derived numbers only, no raw payloads)
ALTER TABLE activities ADD COLUMN IF NOT EXISTS training_load double precision;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS aerobic_te double precision;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS anaerobic_te double precision;
ALTER TABLE wellness ADD COLUMN IF NOT EXISTS acute_load double precision;
ALTER TABLE wellness ADD COLUMN IF NOT EXISTS chronic_load double precision;
ALTER TABLE wellness ADD COLUMN IF NOT EXISTS load_ratio double precision;
ALTER TABLE wellness ADD COLUMN IF NOT EXISTS training_status text;

-- Weeks written and approved in the app (weeks not in plan.ts). choices = the form, workouts = the 7 built days.
CREATE TABLE IF NOT EXISTS plan_weeks (
  week_start date PRIMARY KEY,
  choices jsonb NOT NULL,
  workouts jsonb NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now()
);

-- Strength sessions added, removed or moved by the athlete in the app (session null = none that day)
CREATE TABLE IF NOT EXISTS strength_overrides (
  date date PRIMARY KEY,
  session text,                        -- A | A1 | C | B | B+P
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Coach chat conversations: text, proposals and the athlete's answers. Screenshots are never stored (a count only).
CREATE TABLE IF NOT EXISTS coach_chats (
  id bigserial PRIMARY KEY,
  title text NOT NULL DEFAULT '',
  turns jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Mobility sessions the athlete moved in the app: false = none that day, true = one moved in
CREATE TABLE IF NOT EXISTS mobility_overrides (
  date date PRIMARY KEY,
  has_session boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
`;
