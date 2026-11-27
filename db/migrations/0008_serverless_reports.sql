-- ============================================================================
-- 0008_serverless_reports.sql — what the worker-less (Vercel-only) deployment
-- writes: client-finalized reports, in-process ingestion metadata, and a
-- checkpoint that assigns turn order itself.
-- Idempotent; safe to re-run. Requires 0001–0007.
-- ============================================================================

-- Reports finalized by the client (POST /sessions/:id/finalize with a report):
-- the full report page and History read these.
alter table interviews add column if not exists summary_markdown text;
alter table interviews add column if not exists questions_data   jsonb;
alter table interviews add column if not exists metrics          jsonb not null default '{}'::jsonb;

-- In-process ingestion records where a resume came from and how it was parsed.
alter table resumes add column if not exists filename     text;
alter table resumes add column if not exists parse_source text;

-- Private bucket for uploaded PDFs (Supabase Storage). Uploads go through
-- short-lived signed URLs minted server-side; the bucket is never public.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public)
    values ('resumes', 'resumes', false)
    on conflict (id) do nothing;
  end if;
end $$;

-- Checkpoint v2: the same CAS + idempotent insert, but the turn sequence is
-- assigned here when the client does not send one (it never needs to), and a
-- checkpoint that carries no code does not erase code saved earlier.
create or replace function checkpoint_session(
  p_session uuid, p_owner text, p_expected int,
  p_round text, p_elapsed int,
  p_turns jsonb, p_code text, p_lang text
) returns int
language plpgsql as $$
declare
  v_rev  int;
  v_base int;
begin
  select revision into v_rev from interview_sessions
   where id = p_session and user_id = p_owner for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if v_rev is distinct from p_expected then
    raise exception 'revision_conflict' using errcode = 'P0002';
  end if;

  insert into interview_rounds (session_id, round, status, elapsed_ms, code_text, code_language)
  values (p_session, p_round, 'active', p_elapsed, p_code, p_lang)
  on conflict (session_id, round) do update set
    elapsed_ms    = excluded.elapsed_ms,
    code_text     = coalesce(excluded.code_text, interview_rounds.code_text),
    code_language = coalesce(excluded.code_language, interview_rounds.code_language),
    updated_at    = now();

  select coalesce(max(seq), 0) into v_base
    from interview_turns where session_id = p_session and round = p_round;

  insert into interview_turns (session_id, round, turn_uuid, seq, role, text, delivered_text, question_id, status)
  select p_session, p_round,
         (t.value->>'turnId')::uuid,
         coalesce((t.value->>'seq')::int, v_base + t.ordinality::int),
         t.value->>'role', t.value->>'text',
         nullif(t.value->>'deliveredText', ''), nullif(t.value->>'questionId', '')::uuid,
         coalesce(t.value->>'status', 'complete')
    from jsonb_array_elements(
           case jsonb_typeof(p_turns) when 'array' then p_turns else '[]'::jsonb end
         ) with ordinality as t(value, ordinality)
  on conflict (session_id, turn_uuid) do nothing;

  update interview_sessions
     set revision = revision + 1, updated_at = now(), current_round = p_round
   where id = p_session;
  select revision into v_rev from interview_sessions where id = p_session;
  return v_rev;
end $$;
