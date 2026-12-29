-- Accounts, institutes, the student roster, sign-in sessions and devices.
--
-- Applied once, in order, by server/db/migrate.ts. Never edit a migration that
-- has run anywhere: add a new file.

create table institutes (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (length(name) between 2 and 160),
  status         text not null default 'active' check (status in ('active','suspended')),
  -- Places in use at once: invited, active and paused students.
  seat_limit     integer not null default 50 check (seat_limit between 1 and 5000),
  max_devices    integer not null default 1 check (max_devices between 1 and 3),
  daily_sessions integer not null default 2 check (daily_sessions between 1 and 10),
  total_sessions integer not null default 100 check (total_sessions between 1 and 1000),
  contact_name   text not null default '',
  contact_phone  text not null default '',
  contact_email  text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table batches (
  id           uuid primary key default gen_random_uuid(),
  institute_id uuid not null references institutes(id) on delete cascade,
  name         text not null check (length(name) between 1 and 120),
  course       text,
  starts_on    date not null,
  ends_on      date not null,
  -- A link the whole class can use. Everyone who uses it waits for approval.
  join_code    text unique,
  join_open    boolean not null default false,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index batches_institute_idx on batches (institute_id, starts_on desc);

create table users (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null default '',
  email               text unique check (email = lower(email)),
  phone               text unique check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  password_hash       text,
  -- Runs the platform, or reviews teaching content. Institute roles are in members.
  platform_role       text check (platform_role in ('admin','reviewer')),
  disabled_at         timestamptz,
  totp_secret         text,
  totp_enabled_at     timestamptz,
  totp_last_step      bigint,
  recovery_codes      text[] not null default '{}',
  password_changed_at timestamptz,
  last_login_at       timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (email is not null or phone is not null)
);

-- One row per person on an institute's books. It exists before the person has
-- an account, so a teacher can prepare a class before anyone signs in.
create table members (
  id               uuid primary key default gen_random_uuid(),
  institute_id     uuid not null references institutes(id) on delete cascade,
  user_id          uuid references users(id) on delete set null,
  role             text not null check (role in ('owner','teacher','student')),
  status           text not null default 'invited'
                   check (status in ('invited','requested','active','paused','left')),
  name             text not null default '',
  email            text check (email = lower(email)),
  phone            text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  roll_no          text not null default '',
  batch_id         uuid references batches(id) on delete set null,
  -- Overrides the batch's course for one student.
  course           text,
  guardian_name    text,
  guardian_contact text,
  consent_status   text not null default 'needed'
                   check (consent_status in ('needed','self','guardian_pending','guardian_confirmed')),
  consent_version  text,
  consent_at       timestamptz,
  consent_by       uuid,
  -- Staff only. Never sent to the student.
  notes            text not null default '',
  -- Staff: false limits a teacher to the batches in batch_staff.
  all_batches      boolean not null default true,
  -- What a person typed on the class link, kept beside the roster entry for the teacher to compare.
  request          jsonb,
  joined_at        timestamptz,
  left_at          timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index members_institute_idx on members (institute_id, role, status);
create index members_batch_idx on members (batch_id) where batch_id is not null;
-- An account belongs to one institute at a time.
create unique index members_user_idx on members (user_id) where user_id is not null and status <> 'left';
create unique index members_email_idx on members (institute_id, email) where email is not null and status <> 'left';
create unique index members_phone_idx on members (institute_id, phone) where phone is not null and status <> 'left';
create unique index members_roll_idx on members (institute_id, lower(roll_no)) where roll_no <> '' and status <> 'left';

create table batch_staff (
  batch_id  uuid not null references batches(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  primary key (batch_id, member_id)
);
create index batch_staff_member_idx on batch_staff (member_id);

-- Personal join links. Only a hash is stored; the code is shown once.
create table invites (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references members(id) on delete cascade,
  code_hash   text not null unique,
  expires_at  timestamptz not null,
  redeemed_at timestamptz,
  revoked_at  timestamptz,
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index invites_member_idx on invites (member_id, created_at desc);
create unique index invites_one_open_idx on invites (member_id) where redeemed_at is null and revoked_at is null;

create table devices (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references users(id) on delete cascade,
  key_id       text not null,
  public_key   jsonb not null,
  label        text not null default 'Unknown device',
  status       text not null check (status in ('active','pending','revoked')),
  last_seen_at timestamptz,
  approved_by  uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, key_id)
);
create index devices_pending_idx on devices (user_id, status);

-- A signed-in browser. The cookie holds a random token; only its hash is here.
create table auth_sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references users(id) on delete cascade,
  token_hash        text not null unique,
  user_agent        text not null default '',
  ip                text not null default '',
  -- Set when the person entered a second factor in this session.
  mfa_at            timestamptz,
  device_id         uuid references devices(id) on delete set null,
  device_ok_until   timestamptz,
  challenge         text,
  challenge_expires timestamptz,
  created_at        timestamptz not null default now(),
  last_seen_at      timestamptz not null default now(),
  expires_at        timestamptz not null
);
create index auth_sessions_user_idx on auth_sessions (user_id, last_seen_at desc);
create index auth_sessions_expiry_idx on auth_sessions (expires_at);

-- One-time links and the step between password and second factor.
create table user_tokens (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  kind       text not null check (kind in ('reset','mfa')),
  token_hash text not null unique,
  attempts   integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);
create index user_tokens_user_idx on user_tokens (user_id, kind);
create index user_tokens_expiry_idx on user_tokens (expires_at);

-- Wrong passwords, counted by what was typed (hashed) whether or not such an
-- account exists, so being locked out says nothing about who has an account.
create table login_failures (
  login_hash   text primary key,
  count        integer not null default 1,
  locked_until timestamptz,
  last_at      timestamptz not null default now()
);

create table audit_log (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid,
  actor_name   text not null default '',
  institute_id uuid,
  -- The person it happened to, for that person's timeline.
  member_id    uuid,
  action       text not null,
  detail       jsonb not null default '{}'::jsonb,
  ip           text not null default '',
  created_at   timestamptz not null default now()
);
create index audit_institute_idx on audit_log (institute_id, created_at desc);
create index audit_member_idx on audit_log (member_id, created_at desc) where member_id is not null;
create index audit_recent_idx on audit_log (created_at desc);
