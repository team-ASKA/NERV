-- The fair play check, see shared/watch.ts. Only facts are stored here, such as
-- "left the page, 12 seconds". No picture and nothing measured on a face ever
-- reaches the server.

-- What the institute chose: nothing, the page only, the camera in full mocks as
-- well, or the camera in every interview.
alter table institutes add column fair_play text not null default 'mocks' check (fair_play in ('off','page','mocks','all'));

-- What this interview is watched by, fixed when it is made. Null is nothing.
alter table interviews add column watch text check (watch in ('page','camera'));
-- Set when a watched interview is closed: 'look' until a teacher says that they
-- have looked at it, then 'seen'.
alter table interviews add column fair_play text check (fair_play in ('clear','look','seen'));
create index interviews_look_idx on interviews (user_id, counted_at) where fair_play = 'look';

-- What the camera check saw over the round: {camera, watched, seen, faced}.
alter table interview_rounds add column watch jsonb;

create table interview_notices (
  interview_id uuid not null references interviews(id) on delete cascade,
  -- Made by the student's page, so that a notice sent twice is stored once.
  id           uuid not null,
  round        text not null,
  kind         text not null,
  slot         integer,
  -- Into the round.
  at_ms        integer not null,
  -- Null while it goes on.
  seconds      integer,
  created_at   timestamptz not null default now(),
  primary key (interview_id, id)
);
