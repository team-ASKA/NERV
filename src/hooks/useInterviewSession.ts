/**
 * useInterviewSession — the single interview loop shared by every round.
 *
 * Loop: stream the interviewer's question from `/api/interview/next` → speak it
 * as it arrives (sentence-pipelined TTS) → open the mic → detect end-of-speech
 * with VAD → transcribe (`/api/stt`) → append to the transcript → ask the next
 * question. Difficulty/tone adaptation and persona live entirely on the server;
 * this hook only orchestrates media + timing and keeps the transcript
 * authoritative.
 *
 * LATENCY
 * -------
 * The gap between a candidate finishing their answer and hearing the next
 * question is the thing that makes a mock interview feel fake, so the work is
 * overlapped rather than queued:
 *   • Speech synthesis starts on the first complete sentence, while the model
 *     is still generating the rest — not after the full reply has arrived.
 *   • The VAD model (a few hundred KB from a CDN) loads *alongside* the first
 *     question instead of before it.
 *   • The STT/TTS functions are pinged on start, so their cold start happens
 *     while the candidate is still hearing the opening question.
 *
 * When VAD can't load, it degrades to manual push-to-talk (`toggleRecording`)
 * and always supports a typed answer (`submitText`) for accessibility. Emotion
 * is pulled from the page via `getEmotion` and folded into each request; it is
 * never required and never fabricated.
 *
 * The engine is created once and holds its own control state in closure vars,
 * mirroring UI-facing values into a reducer — this avoids React stale-closure
 * hazards in the async loop.
 */

import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { EmotionAggregate, ResumeContext, Round, TranscriptTurn } from '../types/interview';
import { createVad, type VadHandle } from '../lib/vad';
import { vocabularyFromResume } from '../lib/vocabulary';
import { PcmRecorder } from '../lib/recorder';
import { voiceService, type Utterance } from '../services/voiceService';
import { streamNextQuestion, type NextQuestionRequest } from '../services/interviewService';
import { logger } from '../lib/logger';

export type InterviewPhase =
  | 'idle'
  | 'connecting'
  | 'speaking'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'ended'
  | 'error';

export interface UseInterviewSessionOptions {
  round: Round;
  resume: ResumeContext | null;
  /**
   * The round's opening question, written ahead of time by the worker. When
   * present, question one is spoken immediately instead of being generated —
   * the difference between a second or two of silence at the start of an
   * interview and none. Read once at the first turn; later turns always stream.
   */
  opener?: string | null;
  /** Number of interviewer questions before the round ends. Default 6. */
  maxQuestions?: number;
  /** Technical round: current Monaco scratchpad contents. */
  getCode?: () => string;
  /** Current rolling emotion aggregate, or null when unavailable. */
  getEmotion?: () => EmotionAggregate | null;
  onInterviewerTurn?: (text: string) => void;
  onCandidateTurn?: (text: string) => void;
  onEnded?: (transcript: TranscriptTurn[]) => void;
}

interface SessionState {
  phase: InterviewPhase;
  transcript: TranscriptTurn[];
  currentQuestion: string;
  liveText: string;
  questionCount: number;
  isUserSpeaking: boolean;
  micActive: boolean;
  recording: boolean;
  vadAvailable: boolean;
  manualMode: boolean;
  degraded: boolean;
  error: string | null;
}

const INITIAL: SessionState = {
  phase: 'idle',
  transcript: [],
  currentQuestion: '',
  liveText: '',
  questionCount: 0,
  isUserSpeaking: false,
  micActive: false,
  recording: false,
  vadAvailable: false,
  manualMode: false,
  degraded: false,
  error: null,
};

const FALLBACK_QUESTION = 'Tell me about a project from your resume that you are most proud of, and your specific role in it.';

/**
 * Full duplex: the interviewer always finishes speaking. What the candidate
 * says meanwhile is captured on the mic channel, buffered, and submitted when
 * the interviewer stops (joined with whatever they are still saying then).
 * Clips shorter than this while the interviewer talks are treated as noise.
 */
const OVERLAP_MIN_SAMPLES = 16_000 * 0.5;

/** Join captured speech segments into one utterance. */
function mergePcm(parts: Float32Array[]): Float32Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/**
 * True when a transcript is mostly the interviewer's own question: speaker
 * echo the canceller let through, not an answer.
 */
function looksLikeEcho(answer: string, question: string): boolean {
  const words = (t: string) => t.toLowerCase().match(/[a-z0-9']{3,}/g) ?? [];
  const said = words(answer);
  if (said.length < 3) return false;
  const asked = new Set(words(question));
  const overlap = said.filter((w) => asked.has(w)).length;
  return overlap / said.length >= 0.6;
}

export interface InterviewSessionApi extends SessionState {
  maxQuestions: number;
  start: () => Promise<void>;
  end: () => void;
  repeat: () => void;
  retry: () => void;
  submitText: (text: string) => void;
  toggleRecording: () => void;
}

export function useInterviewSession(options: UseInterviewSessionOptions): InterviewSessionApi {
  // Bias transcription toward this candidate's own terms.
  useEffect(() => {
    voiceService.setVocabulary(vocabularyFromResume(options.resume));
  }, [options.resume]);

  const [state, patch] = useReducer(
    (prev: SessionState, next: Partial<SessionState>) => ({ ...prev, ...next }),
    INITIAL,
  );

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const engineRef = useRef<Engine | null>(null);
  if (!engineRef.current) {
    engineRef.current = createEngine(patch, optionsRef);
  }
  const engine = engineRef.current;

  // Release all media on unmount. `release` is reusable so React 18 StrictMode's
  // dev-only mount→unmount→mount cycle doesn't permanently kill the engine.
  useEffect(() => () => engine.release(), [engine]);

  const start = useCallback(() => engine.start(), [engine]);
  const end = useCallback(() => engine.end(), [engine]);
  const repeat = useCallback(() => engine.repeat(), [engine]);
  const retry = useCallback(() => engine.retry(), [engine]);
  const submitText = useCallback((text: string) => engine.submitText(text), [engine]);
  const toggleRecording = useCallback(() => engine.toggleRecording(), [engine]);

  return {
    ...state,
    maxQuestions: options.maxQuestions ?? 6,
    start,
    end,
    repeat,
    retry,
    submitText,
    toggleRecording,
  };
}

// ---- engine ----------------------------------------------------------------

interface Engine {
  start(): Promise<void>;
  end(): void;
  repeat(): void;
  retry(): void;
  submitText(text: string): void;
  toggleRecording(): void;
  release(): void;
}

type Patch = (next: Partial<SessionState>) => void;

function createEngine(patch: Patch, optionsRef: { current: UseInterviewSessionOptions }): Engine {
  // Authoritative control state (closure-local, never stale).
  let phase: InterviewPhase = 'idle';
  let transcript: TranscriptTurn[] = [];
  let questionCount = 0;
  let currentQuestion = '';
  let started = false;
  let ended = false;
  let manualMode = false;

  let vad: VadHandle | null = null;
  let vadPromise: Promise<VadHandle> | null = null;
  /** Only true when the mic runs with echo cancellation — see `lib/vad.ts`. */
  let bargeIn = false;
  /** Speech captured while the interviewer was still talking. */
  let earlySegments: Float32Array[] = [];
  let userSpeakingNow = false;
  let utterance: Utterance | null = null;
  let micStream: MediaStream | null = null;
  let recorder: PcmRecorder | null = null;
  let abort: AbortController | null = null;
  /** One answer submission/generation at a time: typed + VAD cannot double-advance. */
  let submitting = false;
  /** Last failed operation for op-specific retry: 'stt' preserves audio. */
  let lastFailure: { op: 'stt' | 'generation'; pcm?: Float32Array; sampleRate?: number } | null = null;
  /**
   * Bumped on every teardown. Mic and VAD acquisition are async, so a request
   * issued before a teardown can resolve after it; adopting that handle would
   * leave the microphone open on a session nobody is in. Anything awaiting
   * hardware compares the generation it started in and releases what it got.
   */
  let generation = 0;

  const maxQuestions = () => optionsRef.current.maxQuestions ?? 6;

  const setPhase = (p: InterviewPhase) => {
    phase = p;
    patch({ phase: p });
  };

  const appendTurn = (role: TranscriptTurn['role'], text: string) => {
    transcript = [...transcript, { role, text }];
    if (role === 'interviewer') questionCount += 1;
    patch({ transcript, questionCount });
  };

  const ensureMic = async (): Promise<MediaStream | null> => {
    if (micStream) return micStream;
    const gen = generation;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (gen !== generation) {
        // Torn down while the permission prompt was open.
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }
      micStream = stream;
      return micStream;
    } catch (err) {
      logger.warn('[session] mic unavailable', (err as Error)?.message);
      // Mic denied or missing must never block answering: fall back to
      // push-to-talk/text explicitly.
      manualMode = true;
      patch({ vadAvailable: false, manualMode: true, error: 'Microphone is unavailable. You can answer by typing or push-to-talk.' });
      return null;
    }
  };

  // --- the loop -------------------------------------------------------------

  const askNext = async () => {
    if (ended) return;
    if (submitting) return; // one generation at a time
    submitting = true;
    const myAbort = new AbortController();
    abort?.abort();
    abort = myAbort;
    const gen = generation;

    setPhase(questionCount === 0 ? 'connecting' : 'thinking');
    patch({ liveText: '', error: null });

    const opts = optionsRef.current;
    const req: NextQuestionRequest = {
      round: opts.round,
      resume: opts.resume,
      transcript,
      emotion: opts.getEmotion?.() ?? null,
      code: opts.round === 'technical' ? opts.getCode?.() : undefined,
    };

    // Speak while the model is still writing: the utterance takes text as it
    // arrives and synthesises each sentence the moment it is complete.
    earlySegments = [];
    if (!bargeIn) vad?.pause();
    patch({ micActive: false, isUserSpeaking: false });
    const speech = voiceService.speakStreaming({ onStart: () => markSpeaking() });
    utterance = speech;

    // A primed opener is the same prompt, run in advance against the same
    // resume, so speaking it is not an approximation of question one — it *is*
    // question one, minus the wait. Only the first turn can use it; everything
    // after depends on what the candidate just said.
    const primed = questionCount === 0 ? (opts.opener ?? '').trim() : '';

    let message = primed;
    let spoken = false;
    let degraded = false;
    let rateLimited = 0;
    let streamPartial = false;
    if (!primed) {
      try {
        for await (const ev of streamNextQuestion(req, abort.signal)) {
          if (ended || gen !== generation) {
            speech.cancel();
            submitting = false;
            return;
          }
          if ('delta' in ev) {
            message += ev.delta;
            spoken = true;
            speech.push(ev.delta);
            patch({ liveText: message });
          } else if ('error' in ev) {
            // Terminal stream error: partial output stays interrupted and the
            // user retries the SAME generation — never a second question.
            streamPartial = ev.error.partial;
            if (!message.trim()) {
              speech.cancel();
              if (utterance === speech) utterance = null;
              submitting = false;
              lastFailure = { op: 'generation' };
              setPhase('error');
              patch({ liveText: '', degraded: true, error: 'The question was interrupted. Hit Retry to ask it again.' });
              return;
            }
            // Text arrived with a non-partial error: the server substituted a
            // scripted backup question. Ask it, flagged as degraded.
            if (!ev.error.partial) degraded = true;
            break;
          } else {
            if (ev.done.message) message = ev.done.message;
            degraded = Boolean(ev.done.degraded);
            rateLimited = ev.done.retryAfter ?? 0;
          }
        }
      } catch (err) {
        logger.error('[session] askNext error', (err as Error)?.message);
      }
    }

    if (ended || gen !== generation) {
      speech.cancel();
      submitting = false;
      return;
    }

    // Rate limited: say so instead of asking a canned question. Substituting the
    // fallback here would put words in the interviewer's mouth and record them
    // in the transcript as though they had been asked, which also corrupts the
    // summary. The 'error' phase is the honest one and already renders a Retry
    // control, so the candidate loses a moment rather than the session.
    if (rateLimited > 0 && !message.trim()) {
      speech.cancel();
      if (utterance === speech) utterance = null;
      submitting = false;
      lastFailure = { op: 'generation' };
      setPhase('error');
      patch({
        liveText: '',
        degraded: true,
        error: `Too many requests in a row. Wait about ${rateLimited}s, then hit Retry.`,
      });
      return;
    }

    // Interrupted mid-stream with partial text: keep what was delivered,
    // mark it, and ask the user to retry — never speak a replacement.
    if (streamPartial) {
      speech.cancel();
      if (utterance === speech) utterance = null;
      submitting = false;
      lastFailure = { op: 'generation' };
      currentQuestion = message.trim();
      if (currentQuestion) {
        appendTurn('interviewer', currentQuestion);
        patch({ currentQuestion, liveText: '' });
      }
      setPhase('error');
      patch({ degraded: true, error: 'The question was interrupted before it finished. Hit Retry to hear it again.' });
      return;
    }

    const finalMessage = message.trim() || FALLBACK_QUESTION;
    if (!message.trim()) degraded = true;
    // A non-streaming fallback delivers the whole reply at once, so nothing has
    // been handed to the synthesiser yet.
    if (!spoken) speech.push(finalMessage);
    speech.end();

    currentQuestion = finalMessage;
    appendTurn('interviewer', finalMessage);
    patch({ currentQuestion: finalMessage, liveText: '', degraded });
    optionsRef.current.onInterviewerTurn?.(finalMessage);
    lastFailure = null;

    await speech.done;
    submitting = false;
    if (utterance === speech) utterance = null;
    // Only a clean finish hands the floor over.
    if (!ended && gen === generation && phase === 'speaking') afterSpeaking();
  };

  /**
   * The interviewer has finished. Anything the candidate said over the
   * question is their answer: submit it now, or, if they are still talking,
   * keep listening and join it with the rest when they stop.
   */
  const afterSpeaking = () => {
    startListening();
    if (!earlySegments.length || userSpeakingNow || submitting || phase !== 'listening') return;
    vad?.pause();
    patch({ micActive: false });
    const merged = mergePcm(earlySegments);
    earlySegments = [];
    void processAnswer(merged, 16000, true);
  };

  /** Entering the speaking phase, from either speech path. */
  const markSpeaking = () => {
    if (ended) return;
    setPhase('speaking');
    // With echo cancellation the detector stays live through our own audio, so
    // the candidate can start answering while the question is still playing.
    if (bargeIn) {
      vad?.start();
      patch({ micActive: true });
    } else {
      vad?.pause();
      patch({ micActive: false });
    }
  };

  /** Re-speak a known question (the Repeat control). Not streamed. */
  const speakQuestion = async (text: string) => {
    if (ended) return;
    utterance?.cancel();
    utterance = null;
    // Move to the speaking phase now so the mic stops being treated as an
    // answer, and re-stamp the grace window when audio actually begins —
    // synthesis of the first sentence can take most of a second.
    earlySegments = [];
    markSpeaking();
    try {
      await voiceService.speak(text, { onStart: () => markSpeaking() });
    } catch {
      /* ignore playback issues */
    }
    if (!ended && phase === 'speaking') afterSpeaking();
  };

  const startListening = () => {
    if (ended) return;
    setPhase('listening');
    patch({ error: null });
    if (manualMode) {
      patch({ micActive: false, recording: false });
      return;
    }
    if (vad) {
      vad.start();
      patch({ micActive: true });
      return;
    }
    // The model is still loading; adopt the mic the moment it is ready.
    void ensureVad().then(() => {
      if (!ended && phase === 'listening') startListening();
    });
  };

  const handleSpeechStart = () => {
    // Speaking over the question never stops it: the two channels run side by
    // side and the answer is collected in parallel.
    if (phase === 'speaking') {
      if (!bargeIn) return;
      userSpeakingNow = true;
      patch({ isUserSpeaking: true });
      return;
    }
    if (phase !== 'listening') return;
    userSpeakingNow = true;
    patch({ isUserSpeaking: true });
  };

  const handleSpeechEnd = (pcm: Float32Array) => {
    userSpeakingNow = false;
    patch({ isUserSpeaking: false });
    if (phase === 'speaking') {
      // Captured over the question: keep it for when the interviewer stops.
      if (bargeIn && pcm.length >= OVERLAP_MIN_SAMPLES) earlySegments.push(pcm.slice());
      return;
    }
    if (phase !== 'listening' || submitting) return;
    vad?.pause();
    patch({ micActive: false });
    const overlapped = earlySegments.length > 0;
    const merged = overlapped ? mergePcm([...earlySegments, pcm]) : pcm;
    earlySegments = [];
    void processAnswer(merged, 16000, overlapped);
  };

  /**
   * Load the detector once, lazily. Kicked off in parallel with the first
   * question so its download is not on the critical path.
   */
  const ensureVad = (): Promise<VadHandle> => {
    if (!vadPromise) {
      const gen = generation;
      vadPromise = createVad({ onSpeechStart: handleSpeechStart, onSpeechEnd: handleSpeechEnd }).then(
        (handle) => {
          if (gen !== generation) {
            // The session ended while the model was still downloading. The
            // handle already holds the mic, so release it rather than adopt it.
            handle.destroy();
            return handle;
          }
          vad = handle;
          manualMode = !handle.available;
          bargeIn = handle.available && handle.echoCancelled;
          patch({ vadAvailable: handle.available, manualMode });
          if (manualMode) void ensureMic();
          return handle;
        },
      );
    }
    return vadPromise;
  };

  const processAnswer = async (pcm: Float32Array, sampleRate: number, overlapped = false) => {
    if (ended) return;
    if (submitting) return;
    submitting = true;
    setPhase('transcribing');
    // Bounded retention for STT retry: keep a capped copy, not the raw stream.
    const kept = pcm.length > 1_440_000 ? pcm.slice(0, 1_440_000) : pcm.slice();
    const { text, retryAfter } = await voiceService.transcribe(pcm, sampleRate);
    if (ended) {
      submitting = false;
      return;
    }

    // The answer was spoken but never transcribed. Keep it and hold the floor —
    // dropping through to `finishAnswer` would look identical to silence and
    // send them back to the mic to repeat it into the same limit.
    if (retryAfter) {
      submitting = false;
      lastFailure = { op: 'stt', pcm: kept, sampleRate };
      setPhase('error');
      patch({
        degraded: true,
        error: `Couldn't send that answer: too many requests. Wait about ${retryAfter}s, then hit Retry to transcribe the same recording.`,
      });
      return;
    }
    submitting = false;

    // Captured while the interviewer was talking and it is mostly the question
    // itself: that is speaker echo, not an answer.
    if (overlapped && looksLikeEcho(text, currentQuestion)) {
      logger.info('[session] dropped echo of the question');
      startListening();
      return;
    }

    finishAnswer(text);
  };

  const finishAnswer = (text: string) => {
    if (ended) return;
    const clean = text.trim();
    if (!clean) {
      // Didn't catch anything — return to listening.
      startListening();
      return;
    }
    appendTurn('candidate', clean);
    optionsRef.current.onCandidateTurn?.(clean);

    if (questionCount >= maxQuestions()) {
      end();
      return;
    }
    void askNext();
  };

  // --- public methods -------------------------------------------------------

  const start = async () => {
    if (started) return;
    started = true;
    ended = false;
    voiceService.unlock();
    // Wake the speech proxies so their cold start lands here rather than on the
    // candidate's first answer.
    voiceService.warm();
    setPhase('connecting');
    patch({ error: null });

    // Deliberately not awaited: the detector downloads while the opening
    // question is being generated and spoken.
    void ensureVad();

    await askNext();
  };

  /** Stop all hardware/network without ending the session semantically. */
  const teardownMedia = () => {
    // Invalidate anything still waiting on hardware (see `generation`).
    generation += 1;
    abort?.abort();
    utterance?.cancel();
    utterance = null;
    voiceService.stopSpeaking();
    try {
      vad?.destroy();
    } catch {
      /* ignore */
    }
    vad = null;
    vadPromise = null;
    bargeIn = false;
    earlySegments = [];
    userSpeakingNow = false;
    if (recorder?.isRecording) recorder.stop();
    recorder = null;
    micStream?.getTracks().forEach((t) => t.stop());
    micStream = null;
  };

  const end = () => {
    if (ended) return;
    ended = true;
    teardownMedia();
    setPhase('ended');
    patch({ micActive: false, recording: false, isUserSpeaking: false });
    optionsRef.current.onEnded?.(transcript);
  };

  const repeat = () => {
    if (ended || !currentQuestion) return;
    if (phase === 'listening') void speakQuestion(currentQuestion);
  };

  const retry = () => {
    if (ended) return;
    patch({ error: null });
    // Operation-specific retry: a failed transcription re-sends the SAME
    // captured audio instead of skipping the answer with a fresh question.
    if (lastFailure?.op === 'stt' && lastFailure.pcm) {
      const { pcm, sampleRate } = lastFailure;
      lastFailure = null;
      void processAnswer(pcm, sampleRate ?? 16000);
      return;
    }
    lastFailure = null;
    void askNext();
  };

  const submitText = (text: string) => {
    if (ended) return;
    if (phase !== 'listening') return;
    if (submitting) return; // typed + VAD speech-end cannot both advance the turn
    submitting = true;
    if (recorder?.isRecording) {
      recorder.stop();
      patch({ recording: false });
    }
    vad?.pause();
    patch({ micActive: false, isUserSpeaking: false });
    submitting = false;
    finishAnswer(text);
  };

  const toggleRecording = () => {
    if (ended || !manualMode) return;
    if (recorder?.isRecording) {
      const { pcm, sampleRate } = recorder.stop();
      patch({ recording: false, micActive: false });
      void processAnswer(pcm, sampleRate);
      return;
    }
    if (phase !== 'listening') return;
    void (async () => {
      const stream = await ensureMic();
      if (!stream || ended) return;
      recorder = new PcmRecorder();
      try {
        recorder.start(stream);
        patch({ recording: true, micActive: true });
      } catch (err) {
        logger.error('[session] recorder start failed', (err as Error)?.message);
        patch({ error: 'Could not start recording.' });
      }
    })();
  };

  /**
   * Release media but keep the engine reusable (used by unmount cleanup).
   * `ended` is left set so an in-flight `askNext` unwinds instead of speaking
   * into a dead component or re-opening the mic; `start` clears it again, which
   * is what lets React 18 StrictMode's mount→unmount→mount survive.
   */
  const release = () => {
    ended = true;
    teardownMedia();
    started = false;
  };

  return { start, end, repeat, retry, submitText, toggleRecording, release };
}
