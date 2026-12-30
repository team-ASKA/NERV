-- The coach of the training ground (server/learning/coach.ts), and what the learning agent did.

-- One sitting on one idea: the coach explains, asks, listens and asks again.
create table coach_sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  topic_id   text not null,
  -- The idea on the map that this moves. Empty when the student took it off meanwhile.
  idea_id    uuid references learner_ideas(id) on delete set null,
  idea       text not null,
  mode       text not null check (mode in ('teach', 'test')),
  -- [{by, text, ask, move, verdict}]: everything that was said, in order.
  steps      jsonb not null default '[]'::jsonb,
  rights     integer not null default 0,
  misses     integer not null default 0,
  done_at    timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index coach_sessions_user_idx on coach_sessions (user_id, updated_at desc);

-- One sentence worth keeping, in words the student can say aloud.
alter table learner_ideas add column keep text not null default '';

-- {text, ideas: [id]}: one misunderstanding that stands behind several ideas, or null.
alter table learner_minds add column pattern jsonb;
-- [{at, text}]: what the agent did, newest first.
alter table learner_minds add column log jsonb not null default '[]'::jsonb;
-- Something was learned with the coach since the last look, so the message is out of date.
alter table learner_minds add column stale boolean not null default false;
