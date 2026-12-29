-- Company rooms with a panel of three (shared/companies.ts, shared/panel.ts),
-- the student's form, the sound of answers, second tries, and what students
-- were asked in real interviews.

-- Companies whose candidates reported this theme, by their id in shared/companies.ts.
alter table questions add column companies text[] not null default '{}';
-- When it was last reported from a real interview.
alter table questions add column seen_on date;

-- What the student wrote about themselves, see shared/form.ts. An interview
-- keeps its own copy in the plan, so changing this does not change the past.
create table candidate_forms (
  user_id    uuid primary key references users(id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- The panel comes back to a thin answer at the end.
alter table interview_turns drop constraint interview_turns_purpose_check;
alter table interview_turns add constraint interview_turns_purpose_check check (purpose in ('probe','hint','deeper','return'));

-- The student's own words that decided the mark, copied exactly.
alter table answer_marks add column quote text not null default '';

-- A second try at the weakest answers of this interview. It is not one of the
-- interviews of the course, and it is left out of every average.
alter table interviews add column retake_of uuid references interviews(id) on delete cascade;
create index interviews_retake_idx on interviews (retake_of) where retake_of is not null;

-- The sound of answers, so that a teacher can hear what a mark was given for.
-- Off unless the institute switches it on, and fixed when an interview is made.
alter table institutes add column keep_sound boolean not null default false;
alter table interviews add column keep_sound boolean not null default false;
create table answer_sounds (
  turn_id      uuid primary key references interview_turns(id) on delete cascade,
  interview_id uuid not null references interviews(id) on delete cascade,
  -- ADPCM packets at 16 kHz as they came in, each with its length before it.
  audio        bytea not null,
  ms           integer not null,
  -- A part is missing, because the connection was lost in the middle.
  cut          boolean not null default false,
  created_at   timestamptz not null default now()
);
create index answer_sounds_interview_idx on answer_sounds (interview_id);
create index answer_sounds_created_idx on answer_sounds (created_at);

-- Work that is set can be a company room.
alter table assignments drop constraint assignments_kind_check;
alter table assignments add constraint assignments_kind_check check (kind in ('drill','round','mock','panel'));
alter table assignments add column company text;

-- What a student was asked in a real interview or test, written down after it.
create table field_reports (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references users(id) on delete cascade,
  institute_id uuid references institutes(id) on delete cascade,
  -- An id from shared/companies.ts, or 'other' with its name.
  company      text not null,
  company_name text not null default '' check (length(company_name) <= 120),
  held_on      date not null,
  stage        text not null check (stage in ('test','psychometric','interview','medical')),
  outcome      text not null default 'waiting' check (outcome in ('waiting','next','selected','not_selected')),
  -- [{text, state: 'new'|'used'|'set_aside', questionId?}]
  questions    jsonb not null default '[]'::jsonb,
  notes        text not null default '' check (length(notes) <= 2000),
  -- 'new' until a reviewer has gone through the questions.
  status       text not null default 'new' check (status in ('new','done')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index field_reports_user_idx on field_reports (user_id, held_on desc);
create index field_reports_institute_idx on field_reports (institute_id, held_on desc);
create index field_reports_new_idx on field_reports (created_at) where status = 'new';
