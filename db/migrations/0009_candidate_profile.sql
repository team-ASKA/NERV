-- ============================================================================
-- 0009_candidate_profile.sql — snapshot the candidate's stated target
-- (experience, target role, company type, focus areas) on each interview
-- session, next to the resume snapshot, so the interviewer and the report are
-- calibrated to what the candidate asked for at the time they started.
-- The live value lives in profiles.profile (jsonb, from 0003).
-- Idempotent; safe to re-run. Requires 0004.
-- ============================================================================

alter table interview_sessions add column if not exists candidate_profile jsonb;
