-- What the learning agent knows about each student (server/learning/mind.ts).

-- One idea under a topic, found in what the student said.
create table learner_ideas (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  topic_id   text not null,
  name       text not null check (length(name) between 2 and 80),
  -- 0 is missing, 1 is certain: shared/graph.ts puts it into words.
  strength   real not null check (strength between 0 and 1),
  -- How it stood when it was first seen, so that progress can be shown.
  first      real not null,
  -- To the student, in one short sentence.
  note       text not null default '',
  -- Their own words, checked against the answer.
  quote      text not null default '',
  mark_id    uuid references answer_marks(id) on delete set null,
  -- Another topic the same misunderstanding touches.
  also_topic text,
  times      integer not null default 1,
  -- The student said that this is not right. It is not used and does not come back.
  dismissed  boolean not null default false,
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now()
);
create unique index learner_ideas_name_idx on learner_ideas (user_id, topic_id, lower(name));

create table learner_minds (
  user_id    uuid primary key references users(id) on delete cascade,
  -- For the interviewer, never shown to the student.
  brief      text not null default '',
  -- From the coach to the student.
  message    text not null default '',
  -- [{text, good}]: how they usually answer.
  habits     jsonb not null default '[]'::jsonb,
  -- [{topicId, why}]: what to work on next.
  focus      jsonb not null default '[]'::jsonb,
  answers    integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Which answers the agent has read.
alter table answer_marks add column learned_at timestamptz;
create index answer_marks_unlearned_idx on answer_marks (user_id, created_at) where learned_at is null and mark is not null;
