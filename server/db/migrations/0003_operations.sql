-- Background jobs, recorded speech, usage counts and problems.

create table jobs (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null,
  -- One job per kind and key, so queueing twice does nothing.
  key          text not null,
  payload      jsonb not null default '{}'::jsonb,
  status       text not null default 'queued' check (status in ('queued','running','done','failed')),
  attempt      integer not null default 0,
  max_attempts integer not null default 3,
  run_id       uuid,
  heartbeat_at timestamptz,
  available_at timestamptz not null default now(),
  last_error   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (kind, key)
);
create index jobs_due_idx on jobs (available_at) where status = 'queued';
create index jobs_running_idx on jobs (heartbeat_at) where status = 'running';

-- Speech is recorded once per sentence and voice, then replayed from here.
create table voice_clips (
  hash       text primary key,
  text       text not null,
  voice      text not null,
  mime       text not null,
  audio      bytea not null,
  ms         integer not null default 0,
  created_at timestamptz not null default now(),
  used_at    timestamptz not null default now()
);

-- What the paid services were used for, per person per day.
create table usage_daily (
  day          date not null,
  user_id      uuid not null references users(id) on delete cascade,
  institute_id uuid,
  metric       text not null,
  amount       double precision not null default 0,
  primary key (day, user_id, metric)
);
create index usage_institute_idx on usage_daily (institute_id, day);

-- Server problems, grouped, for the administrator's health page.
create table server_errors (
  fingerprint text primary key,
  place       text not null,
  message     text not null,
  count       integer not null default 1,
  request_id  text,
  first_at    timestamptz not null default now(),
  last_at     timestamptz not null default now()
);
create index server_errors_recent_idx on server_errors (last_at desc);

-- Backups and other scheduled work write here.
create table ops_events (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null,
  ok         boolean not null,
  detail     text not null default '',
  created_at timestamptz not null default now()
);
create index ops_events_kind_idx on ops_events (kind, created_at desc);
