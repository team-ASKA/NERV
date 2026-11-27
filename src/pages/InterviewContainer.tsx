/**
 * The durable interview: one session, three rounds, one report.
 *
 * The session (and the resume snapshot it is pinned to) comes from the server,
 * so a refresh or a return from the dashboard resumes at the right round. Each
 * round runs in the full InterviewRoom (voice, VAD, on-device expression,
 * scratchpad); when it ends, its transcript is checkpointed to the session. At
 * the end the written evaluation is generated, the report is saved against the
 * session (history), and the candidate lands on the report page.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../lib/apiClient';
import { useAuth } from '../contexts/AuthContext';
import type { InterviewSession, RoundKind } from '../../shared/session';
import type { ResumeContext, Round } from '../types/interview';
import { AppShell } from '../components/AppShell';
import { Button, Card } from '../components/ui';
import { InterviewRoom, RoundLoading } from '../components/interview';
import type { InterviewRoomIntro } from '../components/interview/InterviewRoom';
import { advanceFlow, allExpressions, buildSummaryState, type InterviewFlowState } from '../lib/interviewFlow';
import type { LegacyMessage, RoundArtifacts } from '../lib/roundPayload';
import { buildReport, toPersistedMetrics, toPersistedReport } from '../lib/reportData';
import { generateSummary } from '../services/summaryService';
import { logger } from '../lib/logger';

const ROUNDS: RoundKind[] = ['technical', 'core', 'hr'];

/**
 * Questions per round, scaled to the chosen round length (about 1.5 to 2
 * minutes per question and answer), so the counter matches what fits.
 */
const QUESTIONS_AT_10_MIN: Record<RoundKind, number> = { technical: 6, core: 5, hr: 5 };
function questionsFor(round: RoundKind, minutes: number): number {
  return Math.max(3, Math.round((QUESTIONS_AT_10_MIN[round] * minutes) / 10));
}

function introFor(round: RoundKind, generic: boolean): InterviewRoomIntro {
  if (round === 'technical') {
    return {
      eyebrow: 'Round 1 of 3',
      title: 'Technical round',
      description: generic
        ? 'No resume is attached to this session, so the interviewer will ask general engineering questions.'
        : 'Questions are drawn from the skills and projects on your resume. Answer out loud. The interviewer follows up on what you actually say.',
      bullets: [
        'Speak naturally; the mic detects when you have finished answering.',
        'Use the scratchpad to sketch code. It is read as context, never executed.',
        'Say "could you repeat that" or press Repeat if you miss a question.',
        'Expression is read on your device only. Video never leaves this machine.',
      ],
    };
  }
  if (round === 'core') {
    return {
      eyebrow: 'Round 2 of 3',
      title: 'Core / project round',
      description: generic
        ? 'The interviewer will ask about project work in general terms.'
        : 'A deep dive into the projects on your resume: architecture, trade-offs, and the part you personally owned.',
      bullets: [
        'Expect follow-ups that push on specifics: numbers, decisions, failures.',
        'Describe your own contribution rather than the team’s.',
        '“I don’t know” is a valid answer. The interviewer moves on rather than grinding.',
      ],
    };
  }
  return {
    eyebrow: 'Round 3 of 3',
    title: 'HR / behavioural round',
    description: generic
      ? 'Standard behavioural questions on motivation, teamwork and communication.'
      : 'Motivation, teamwork and communication, grounded in the experience on your resume.',
    bullets: [
      'Answer with concrete situations rather than general statements.',
      'Structure matters here: situation, what you did, what happened.',
      'Your full report is generated as soon as this round ends.',
    ],
  };
}

function toResumeContext(session: InterviewSession): ResumeContext | null {
  const r = session.resume;
  const candidate = session.candidate ?? null;
  // A general interview still carries the candidate's stated target.
  if (!r) {
    return candidate
      ? { candidate, skills: [], projects: [], experience: [], achievements: [], education: [] }
      : null;
  }
  return {
    candidate,
    name: r.name || undefined,
    title: r.title || undefined,
    summary: r.summary || undefined,
    skills: r.skills ?? [],
    projects: r.projects ?? [],
    experience: r.experience ?? [],
    achievements: r.achievements ?? [],
    education: r.education ?? [],
  };
}

/** Rebuild the flow for rounds already finished in an earlier visit. */
function restoreFlow(session: InterviewSession, resume: ResumeContext | null): InterviewFlowState {
  const flow: InterviewFlowState = {
    roundDuration: session.durationMinutes,
    resumeData: resume,
    conversationId: session.id,
  };
  const currentIndex = ROUNDS.indexOf(session.currentRound);
  for (const round of ROUNDS.slice(0, Math.max(0, currentIndex))) {
    const turns = session.rounds[round]?.turns ?? [];
    if (!turns.length) continue;
    const messages: LegacyMessage[] = turns.map((t, i) => ({
      id: `${round}_${t.role === 'interviewer' ? 'ai' : 'user'}_${i}`,
      text: t.text,
      sender: t.role === 'interviewer' ? 'ai' : 'user',
      timestamp: new Date(t.createdAt),
      round: round as Round,
    }));
    if (round === 'technical') {
      flow.technicalMessages = messages;
      if (session.rounds.technical.codeText) {
        flow.code = session.rounds.technical.codeText ?? undefined;
        flow.codeLanguage = session.rounds.technical.codeLanguage ?? undefined;
      }
    } else if (round === 'core') flow.coreMessages = messages;
    else flow.hrMessages = messages;
  }
  return flow;
}

export default function InterviewContainer() {
  const { sessionId } = useParams();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [round, setRound] = useState<RoundKind>('technical');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<string | null>(null);
  const flowRef = useRef<InterviewFlowState>({});
  const revisionRef = useRef(0);
  const resumeRef = useRef<ResumeContext | null>(null);

  useEffect(() => {
    if (!sessionId || !currentUser) return;
    let cancelled = false;
    setLoading(true);
    apiFetch<{ session: InterviewSession }>(`/api/sessions/${sessionId}`)
      .then(({ session: s }) => {
        if (cancelled) return;
        if (s.status === 'complete') {
          navigate(`/reports/${s.id}`, { replace: true });
          return;
        }
        const resume = toResumeContext(s);
        resumeRef.current = resume;
        revisionRef.current = s.revision;
        flowRef.current = restoreFlow(s, resume);
        setSession(s);
        setRound(s.currentRound);
      })
      .catch((e) => {
        if (!cancelled) setError((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, currentUser, navigate]);

  /** Persist a finished round's transcript. Best-effort: the report never waits on it. */
  const checkpoint = useCallback(
    async (artifacts: RoundArtifacts, nextRound: RoundKind | null) => {
      if (!sessionId) return;
      const turns = artifacts.transcript
        .filter((t) => t.text.trim())
        .map((t) => ({ turnId: crypto.randomUUID(), role: t.role, text: t.text.slice(0, 20_000) }));
      try {
        for (let i = 0; i < Math.max(1, turns.length); i += 10) {
          const { revision } = await apiFetch<{ revision: number }>(`/api/sessions/${sessionId}/round`, {
            method: 'PATCH',
            body: JSON.stringify({
              expectedRevision: revisionRef.current,
              round: artifacts.round,
              appendTurns: turns.slice(i, i + 10),
              elapsedMs: Math.min(3_600_000, artifacts.durationMinutes * 60_000),
              codeText: artifacts.code,
              codeLanguage: artifacts.codeLanguage,
            }),
          });
          revisionRef.current = revision;
        }
        if (nextRound) {
          // Move the session pointer so a refresh resumes at the next round.
          const { revision } = await apiFetch<{ revision: number }>(`/api/sessions/${sessionId}/round`, {
            method: 'PATCH',
            body: JSON.stringify({ expectedRevision: revisionRef.current, round: nextRound, appendTurns: [], elapsedMs: 0 }),
          });
          revisionRef.current = revision;
        }
      } catch (err) {
        logger.warn('[interview] checkpoint failed', (err as Error)?.message);
      }
    },
    [sessionId],
  );

  const finish = useCallback(
    async (flow: InterviewFlowState, roundType: Round | 'full') => {
      setFinishing('Analysing your interview and writing your report…');
      const resume = resumeRef.current;
      const { summary } = await generateSummary({
        resume,
        technical: flow.technicalMessages ?? [],
        core: flow.coreMessages ?? [],
        hr: flow.hrMessages ?? [],
        emotions: flow.emotionAvailable ? allExpressions(flow) : null,
        code: flow.code,
      });
      const state = buildSummaryState(flow, { summary, roundType });
      const report = buildReport(state);

      setFinishing('Saving your report…');
      try {
        await apiFetch(`/api/sessions/${sessionId}/finalize`, {
          method: 'POST',
          body: JSON.stringify({
            report: {
              summaryMarkdown: summary,
              questionsData: toPersistedReport(report),
              metrics: toPersistedMetrics(report),
              totalDurationMinutes: report.totalDurationMinutes,
            },
          }),
        });
      } catch (err) {
        logger.warn('[interview] report save failed; showing it unsaved', (err as Error)?.message);
      }
      navigate('/nerv-summary', { state: { ...state, sessionId }, replace: true });
    },
    [navigate, sessionId],
  );

  const onRoundComplete = useCallback(
    async (artifacts: RoundArtifacts) => {
      const flow = advanceFlow(flowRef.current, artifacts);
      flowRef.current = flow;
      const idx = ROUNDS.indexOf(artifacts.round as RoundKind);
      const next = ROUNDS[idx + 1] ?? null;
      setFinishing(next ? 'Saving this round…' : 'Saving your interview…');
      await checkpoint(artifacts, next);
      if (next) {
        setFinishing(null);
        setRound(next);
        window.scrollTo({ top: 0 });
      } else {
        await finish(flow, 'full');
      }
    },
    [checkpoint, finish],
  );

  const onFinishEarly = useCallback(
    async (artifacts: RoundArtifacts) => {
      const flow = advanceFlow(flowRef.current, artifacts);
      flowRef.current = flow;
      setFinishing('Saving your interview…');
      await checkpoint(artifacts, null);
      await finish(flow, artifacts.round as Round);
    },
    [checkpoint, finish],
  );

  if (loading) return <RoundLoading label="Restoring your session…" />;
  if (error || !session) {
    return (
      <AppShell>
        <Card className="m-8 p-6">
          <h1 className="text-lg font-semibold">Could not open that interview</h1>
          <p className="mt-1 text-sm text-white/60">{error ?? 'Not found.'}</p>
          <Link to="/dashboard" className="mt-4 inline-block">
            <Button>Back to dashboard</Button>
          </Link>
        </Card>
      </AppShell>
    );
  }
  if (finishing) return <RoundLoading label={finishing} />;

  const isLast = round === 'hr';
  return (
    <InterviewRoom
      key={round}
      round={round}
      resume={resumeRef.current}
      durationMinutes={session.durationMinutes}
      maxQuestions={questionsFor(round, session.durationMinutes)}
      enableCode={round === 'technical'}
      intro={introFor(round, !session.resume)}
      completeLabel={isLast ? 'See my report' : `Continue to the ${round === 'technical' ? 'core' : 'HR'} round`}
      secondaryAction={
        isLast ? undefined : { label: 'Finish here and see my report', onClick: (a) => void onFinishEarly(a) }
      }
      onComplete={(a) => void onRoundComplete(a)}
      onExit={() => navigate('/dashboard')}
    />
  );
}
