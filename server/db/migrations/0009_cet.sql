-- The written test: IMU-CET and the tests companies hold (shared/cet).

create table cet_questions (
  id          text primary key,
  topic_id    text not null,
  subject     text not null check (subject in ('physics','maths','chemistry','english','gk','aptitude')),
  level       integer not null default 2 check (level between 1 and 3),
  text        text not null check (length(text) between 1 and 1000),
  -- Four, in the order they were written. Each student sees them in an order of their own.
  options     jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  answer      smallint not null check (answer between 0 and 3),
  solution    text not null default '',
  -- Questions that differ only in their figures share one: never two of them in one paper.
  family      text not null,
  source      text not null check (source in ('written','made','person')),
  status      text not null default 'draft' check (status in ('draft','approved','rejected')),
  version     integer not null default 1,
  reviewed_by uuid references users(id) on delete set null,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index cet_questions_topic_idx on cet_questions (topic_id, status);

alter table content_history drop constraint content_history_kind_check;
alter table content_history add constraint content_history_kind_check check (kind in ('question','lesson','cet'));

create table cet_attempts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id) on delete cascade,
  institute_id  uuid references institutes(id) on delete set null,
  kind          text not null check (kind in ('practice','test','paper')),
  -- A paper's id in shared/cet/papers.ts, 'subject:physics', 'topic:physics.motion' or 'mistakes'.
  what          text not null,
  -- [{q: question, o: the order its options were shown in, a: which of those is right}], fixed at the start.
  items         jsonb not null,
  size          integer not null check (size between 1 and 200),
  -- Which option was chosen for each, or null.
  answers       jsonb not null default '[]'::jsonb,
  -- Goes up with every save, so that a second window cannot wipe out the first.
  rev           integer not null default 0,
  wrong         numeric(4,2) not null default 0,
  started_at    timestamptz not null default now(),
  -- Null for practice, which has no clock.
  ends_at       timestamptz,
  finished_at   timestamptz,
  answered      integer not null default 0,
  percent       integer check (percent between 0 and 100),
  result        jsonb,
  check (kind = 'practice' or ends_at is not null)
);
create index cet_attempts_user_idx on cet_attempts (user_id, started_at desc);
create index cet_attempts_institute_idx on cet_attempts (institute_id, finished_at desc) where kind <> 'practice';
create index cet_attempts_open_idx on cet_attempts (ends_at) where finished_at is null and ends_at is not null;
-- One clock at a time.
create unique index cet_attempts_one_idx on cet_attempts (user_id) where finished_at is null and kind <> 'practice';

-- Every question a student has met, and how it went the last time.
create table cet_met (
  user_id     uuid not null references users(id) on delete cascade,
  question_id text not null references cet_questions(id) on delete cascade,
  topic_id    text not null,
  times       integer not null default 1,
  rights      integer not null default 0,
  -- Null when it was left blank.
  last        boolean,
  last_at     timestamptz not null default now(),
  primary key (user_id, question_id)
);
create index cet_met_topic_idx on cet_met (user_id, topic_id);

-- For the class list.
alter table learner_stats add column written_done integer not null default 0;
alter table learner_stats add column written_last integer;
alter table learner_stats add column written_best integer;
-- What decides who is ready (shared/ready.ts): results of the last ten interviews and of the last two full ones, oldest first.
alter table learner_stats add column scored_done integer not null default 0;
alter table learner_stats add column recent integer[] not null default '{}';
alter table learner_stats add column full_recent integer[] not null default '{}';
alter table learner_stats add column weak_safety integer not null default 0;

-- Work that is set can be a written test.
alter table assignments drop constraint assignments_type_check;
alter table assignments add constraint assignments_type_check check (type in ('interview','practice','lesson','test'));
alter table assignments add column paper text;
alter table assignments add constraint assignments_paper_check check ((type = 'test') = (paper is not null));
alter table assignment_done add column attempt_id uuid references cet_attempts(id) on delete set null;
