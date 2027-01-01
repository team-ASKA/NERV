-- Full LMS suite: chapter-wise notes/DPPs & watermark download-lock, CBT fair-play & sectional timers,
-- psychometric (16PF & SJT) + AI-graded 300-word essay prep, and centralized maritime sponsorship drive calendar.

-- 1. Chapter-wise PDF notes, DPPs, download-lock & student completion tracking
alter table institute_resources drop constraint if exists institute_resources_kind_check;
alter table institute_resources add constraint institute_resources_kind_check
  check (kind in ('ebook', 'pdf', 'question_bank', 'notes', 'dpp', 'link'));

alter table institute_resources add column if not exists subject text not null default 'general';
alter table institute_resources add column if not exists chapter text not null default '';
alter table institute_resources add column if not exists download_locked boolean not null default false;

create table if not exists resource_progress (
  user_id uuid not null references users(id) on delete cascade,
  resource_id uuid not null references institute_resources(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, resource_id)
);
create index if not exists resource_progress_res_idx on resource_progress (resource_id);

-- 2. CBT fair-play telemetry, sectional timers & diagram support
alter table cet_attempts add column if not exists fair_play jsonb;
alter table teacher_tests add column if not exists sections jsonb;
alter table teacher_tests add column if not exists proctored boolean not null default false;
alter table teacher_test_attempts add column if not exists fair_play jsonb;
alter table institute_question_bank add column if not exists image_url text;

-- 3. Psychometric (16PF & Maritime SJT) & 300-word Essay Prep
create table if not exists psychometric_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  institute_id uuid references institutes(id) on delete set null,
  kind text not null check (kind in ('16pf', 'sjt')),
  answers jsonb not null default '{}'::jsonb,
  scores jsonb not null default '{}'::jsonb,
  overall integer not null default 0 check (overall between 0 and 100),
  consistency integer check (consistency between 0 and 100),
  desirability_flag boolean not null default false,
  summary text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists psychometric_attempts_user_idx on psychometric_attempts (user_id, created_at desc);
create index if not exists psychometric_attempts_inst_idx on psychometric_attempts (institute_id, created_at desc);

create table if not exists essay_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  institute_id uuid references institutes(id) on delete set null,
  company text,
  prompt_id text not null,
  prompt_title text not null,
  body text not null,
  word_count integer not null default 0,
  duration_sec integer not null default 0,
  pasted boolean not null default false,
  score integer not null default 0 check (score between 0 and 100),
  breakdown jsonb not null default '{}'::jsonb,
  feedback jsonb not null default '{}'::jsonb,
  model_used text not null default 'rubric',
  created_at timestamptz not null default now()
);
create index if not exists essay_attempts_user_idx on essay_attempts (user_id, created_at desc);
create index if not exists essay_attempts_inst_idx on essay_attempts (institute_id, created_at desc);

-- 4. Sponsorship Drive Calendar & Student Application Tracker
create table if not exists sponsorship_drives (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references institutes(id) on delete cascade,
  company_id text not null default 'other',
  title text not null,
  intake text not null default '',
  programme text not null default 'DNS',
  status text not null default 'upcoming' check (status in ('open', 'closing_soon', 'upcoming', 'check_notice', 'closed')),
  opens_on date,
  closes_on date,
  exam_on date,
  eligibility text not null default '',
  apply_url text,
  notes text not null default '',
  author_id uuid references users(id) on delete set null,
  author_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sponsorship_drives_inst_idx on sponsorship_drives (institute_id, status, closes_on);

create table if not exists student_drive_tracks (
  user_id uuid not null references users(id) on delete cascade,
  institute_id uuid references institutes(id) on delete set null,
  drive_key text not null,
  status text not null check (status in ('interested', 'applied', 'test_done', 'interview_scheduled', 'selected', 'not_selected')),
  notes text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, drive_key)
);
create index if not exists student_drive_tracks_inst_idx on student_drive_tracks (institute_id, drive_key);
