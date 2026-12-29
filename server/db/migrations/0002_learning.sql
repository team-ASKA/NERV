-- Teaching content, interviews, marks, each student's record, and what teachers set.

create table questions (
  id          text primary key,
  topic_id    text not null,
  round       text not null check (round in ('technical','core','hr')),
  level       integer not null default 1 check (level between 1 and 3),
  text        text not null,
  -- Marking points. Never sent to a student before they answer.
  key         text not null default '',
  source      text not null default 'starter',
  -- Students are asked approved questions only.
  status      text not null default 'draft' check (status in ('draft','approved','rejected')),
  version     integer not null default 1,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index questions_status_idx on questions (status, topic_id);

create table lessons (
  topic_id    text primary key,
  -- {idea, points[], example, trap, body, links[]}: see shared/lessons.ts
  content     jsonb not null,
  -- Which approved notes an AI lesson was written from, so it is rewritten when they change.
  notes_hash  text,
  source      text not null default 'ai' check (source in ('ai','person')),
  status      text not null default 'draft' check (status in ('draft','approved')),
  version     integer not null default 1,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Every saved version of a question or lesson, so an edit can be undone.
create table content_history (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('question','lesson')),
  item_id    text not null,
  version    integer not null,
  data       jsonb not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index content_history_item_idx on content_history (kind, item_id, version desc);

create table assignments (
  id           uuid primary key default gen_random_uuid(),
  institute_id uuid not null references institutes(id) on delete cascade,
  batch_id     uuid references batches(id) on delete cascade,
  member_ids   uuid[] not null default '{}',
  title        text not null check (length(title) between 1 and 160),
  note         text not null default '',
  type         text not null check (type in ('interview','practice','lesson')),
  -- interview: drill, round or mock. practice: how many answers.
  kind         text check (kind in ('drill','round','mock')),
  amount       integer check (amount between 1 and 50),
  topic_id     text,
  due_on       date not null,
  created_by   uuid,
  closed_at    timestamptz,
  created_at   timestamptz not null default now(),
  check (batch_id is not null or cardinality(member_ids) > 0)
);
create index assignments_institute_idx on assignments (institute_id, due_on desc);
create index assignments_batch_idx on assignments (batch_id) where batch_id is not null;

create table interviews (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id) on delete cascade,
  institute_id  uuid references institutes(id) on delete set null,
  status        text not null default 'active' check (status in ('active','complete','abandoned')),
  kind          text not null,
  -- The questions, chosen and fixed when the interview is made.
  plan          jsonb not null,
  course        text,
  current_round text not null default 'technical',
  assignment_id uuid references assignments(id) on delete set null,
  -- Set when the first answer is saved: only then does it use up an allowance.
  counted_at    timestamptz,
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index interviews_user_idx on interviews (user_id, created_at desc);
create index interviews_counted_idx on interviews (user_id, counted_at) where counted_at is not null;
create index interviews_institute_idx on interviews (institute_id, counted_at desc) where counted_at is not null;
create index interviews_open_idx on interviews (updated_at) where status = 'active';
-- One interview at a time per student, enforced here rather than in code.
create unique index interviews_one_live_idx on interviews (user_id) where status = 'active';

create table interview_rounds (
  interview_id uuid not null references interviews(id) on delete cascade,
  round        text not null,
  status       text not null default 'active' check (status in ('active','complete')),
  elapsed_ms   integer not null default 0,
  -- What a dropped connection left behind: {tab, got, question, text}.
  half         jsonb,
  updated_at   timestamptz not null default now(),
  primary key (interview_id, round)
);

create table interview_turns (
  id           uuid primary key,
  interview_id uuid not null references interviews(id) on delete cascade,
  round        text not null,
  seq          integer not null,
  role         text not null check (role in ('interviewer','candidate')),
  text         text not null,
  slot         integer,
  kind         text check (kind in ('main','followup')),
  input        text check (input in ('voice','typed')),
  -- Milliseconds for each step of answering, for the latency figures.
  timing       jsonb,
  created_at   timestamptz not null default now(),
  unique (interview_id, round, seq)
);
create index interview_turns_timing_idx on interview_turns (created_at desc) where timing is not null;

create table reports (
  interview_id   uuid primary key references interviews(id) on delete cascade,
  user_id        uuid not null references users(id) on delete cascade,
  institute_id   uuid,
  percent        integer check (percent between 0 and 100),
  minutes        integer not null default 0,
  -- {summary, communication, strengths[], priorities[]}
  body           jsonb not null,
  provider       text not null default '',
  model          text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index reports_user_idx on reports (user_id, created_at desc);

-- One row per question answered, from an interview or from practice.
create table answer_marks (
  id           uuid primary key,
  user_id      uuid not null references users(id) on delete cascade,
  institute_id uuid,
  interview_id uuid references interviews(id) on delete cascade,
  source       text not null check (source in ('interview','practice')),
  round        text not null,
  slot         integer not null default 0,
  topic_id     text not null,
  question_id  text,
  question     text not null,
  answer       text not null default '',
  mark         integer check (mark between 0 and 4),
  reason       text not null default '',
  better       text not null default '',
  unsafe       boolean not null default false,
  -- What the AI said, kept so a teacher's correction can be undone.
  ai_mark      integer check (ai_mark between 0 and 4),
  ai_reason    text not null default '',
  ai_unsafe    boolean not null default false,
  benchmark    boolean not null default false,
  -- False for a second try made after seeing the model answer.
  counts       boolean not null default true,
  corrected_by uuid,
  corrected_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index answer_marks_user_idx on answer_marks (user_id, created_at);
create index answer_marks_interview_idx on answer_marks (interview_id, round, slot);
create index answer_marks_question_idx on answer_marks (question_id, created_at desc);

create table topic_mastery (
  user_id    uuid not null references users(id) on delete cascade,
  topic_id   text not null,
  score      real not null default 0,
  level      integer not null default 1,
  attempts   integer not null default 0,
  last_mark  integer,
  last_at    timestamptz,
  due_at     timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

-- One row per student, rebuilt after each report, so a class list is one query.
create table learner_stats (
  user_id         uuid primary key references users(id) on delete cascade,
  sessions_done   integer not null default 0,
  practice_done   integer not null default 0,
  last_active_at  timestamptz,
  last_percent    integer,
  average_percent integer,
  benchmarks      jsonb not null default '[]'::jsonb,
  weak_topics     jsonb not null default '[]'::jsonb,
  safety_flags    integer not null default 0,
  -- India dates on which something was answered, newest first, for the streak.
  active_days     text[] not null default '{}',
  updated_at      timestamptz not null default now()
);

create table lesson_reads (
  user_id  uuid not null references users(id) on delete cascade,
  topic_id text not null,
  version  integer not null,
  read_at  timestamptz not null default now(),
  primary key (user_id, topic_id)
);

create table assignment_done (
  assignment_id uuid not null references assignments(id) on delete cascade,
  user_id       uuid not null references users(id) on delete cascade,
  interview_id  uuid references interviews(id) on delete set null,
  done_at       timestamptz not null default now(),
  primary key (assignment_id, user_id)
);
create index assignment_done_user_idx on assignment_done (user_id);

create table announcements (
  id           uuid primary key default gen_random_uuid(),
  institute_id uuid not null references institutes(id) on delete cascade,
  batch_id     uuid references batches(id) on delete cascade,
  title        text not null check (length(title) between 1 and 160),
  body         text not null default '',
  ends_on      date,
  created_by   uuid,
  author_name  text not null default '',
  created_at   timestamptz not null default now()
);
create index announcements_institute_idx on announcements (institute_id, created_at desc);

create table announcement_reads (
  announcement_id uuid not null references announcements(id) on delete cascade,
  user_id         uuid not null references users(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

create table report_comments (
  id           uuid primary key default gen_random_uuid(),
  interview_id uuid not null references interviews(id) on delete cascade,
  author_id    uuid,
  author_name  text not null default '',
  body         text not null check (length(body) between 1 and 2000),
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index report_comments_interview_idx on report_comments (interview_id, created_at);
