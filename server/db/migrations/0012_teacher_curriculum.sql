-- Teacher-managed curriculum overrides, institute resources (ebooks, PDFs, question banks),
-- custom institute question bank, and teacher-created / conducted custom tests.

create table if not exists institute_curriculum (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references institutes(id) on delete cascade,
  week integer not null check (week between 1 and 26),
  title text not null,
  summary text not null default '',
  topics jsonb not null default '[]'::jsonb,
  benchmark boolean not null default false,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (institute_id, week)
);
create index if not exists institute_curriculum_inst_idx on institute_curriculum (institute_id, week);

create table if not exists institute_resources (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references institutes(id) on delete cascade,
  batch_id uuid references batches(id) on delete set null,
  week integer check (week between 1 and 26),
  kind text not null check (kind in ('ebook', 'pdf', 'question_bank', 'notes', 'link')),
  title text not null,
  description text not null default '',
  url text,
  file_name text,
  mime_type text,
  file_size integer,
  file_data bytea,
  author_id uuid references users(id) on delete set null,
  author_name text not null,
  created_at timestamptz not null default now()
);
create index if not exists institute_resources_inst_idx on institute_resources (institute_id, created_at desc);

create table if not exists institute_question_bank (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references institutes(id) on delete cascade,
  subject text not null check (subject in ('physics', 'maths', 'chemistry', 'english', 'gk', 'aptitude', 'maritime', 'general')),
  topic text not null default '',
  level smallint not null default 2 check (level between 1 and 3),
  text text not null,
  options jsonb not null,
  answer smallint not null check (answer between 0 and 3),
  solution text not null default '',
  author_id uuid references users(id) on delete set null,
  author_name text not null,
  created_at timestamptz not null default now()
);
create index if not exists institute_question_bank_inst_idx on institute_question_bank (institute_id, subject, created_at desc);

create table if not exists teacher_tests (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references institutes(id) on delete cascade,
  batch_id uuid references batches(id) on delete set null,
  title text not null,
  description text not null default '',
  minutes integer not null check (minutes between 5 and 240),
  wrong numeric(4,2) not null default 0.25 check (wrong between 0 and 1),
  status text not null default 'draft' check (status in ('draft', 'live', 'closed')),
  due_on date,
  questions jsonb not null,
  author_id uuid references users(id) on delete set null,
  author_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists teacher_tests_inst_idx on teacher_tests (institute_id, status, created_at desc);

create table if not exists teacher_test_attempts (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references teacher_tests(id) on delete cascade,
  institute_id uuid not null references institutes(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  answers jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  finished_at timestamptz,
  score numeric(6,2),
  percent integer check (percent between 0 and 100),
  right_count integer not null default 0,
  wrong_count integer not null default 0,
  blank_count integer not null default 0,
  unique (test_id, user_id)
);
create index if not exists teacher_test_attempts_test_idx on teacher_test_attempts (test_id);
create index if not exists teacher_test_attempts_user_idx on teacher_test_attempts (user_id);
