-- How a student comes across while they answer, see shared/mood.ts: keen on the
-- subject, unsure, tense and so on. The interviewer reacts to it.
--
-- Until now nothing measured on a face reached the server (0006). From here on
-- a few averages do, such as "smiles a little more than usual", where the
-- institute allows it and the student has their camera on. Still no picture and
-- no sound, and nobody could be recognised by these numbers.

alter table institutes add column moods boolean not null default true;
-- Fixed when the interview is made. Those from before were not read.
alter table interviews add column moods boolean not null default false;

-- On answers: {kind, also, trust, energy, sureness, calm, why}.
alter table interview_turns add column mood jsonb;
-- On the interviewer's follow-ups: why they stayed on the question.
alter table interview_turns add column purpose text check (purpose in ('probe','hint','deeper'));

-- How somebody usually sounds and looks while speaking, so that the second
-- interview already knows them. For each measure: how many answers, and their average.
create table usuals (
  user_id    uuid primary key references users(id) on delete cascade,
  usual      jsonb not null,
  updated_at timestamptz not null default now()
);
