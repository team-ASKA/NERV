/** One question at a time: answer aloud or in writing, see why, say it again better. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ArrowRight, Mic, Square, Volume2 } from 'lucide-react';
import type { LearnHome, LessonView, PracticeQuestion, PracticeResult } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useApi } from '../../api/useApi';
import { LessonBody } from '../../components/LessonBody';
import { Shell } from '../../components/Shell';
import { Loading, PageTitle, Problem, ROUND, STANDING, Stage, Wrong, markColour, markWord, sentence } from '../../components/parts';
import { Button, Select, Textarea } from '../../components/ui';
import { cn } from '../../lib/cn';
import { warmUp } from '../../voice/sound';
import { speakQuestion } from '../../voice/speakQuestion';
import { useDictation } from '../../voice/useDictation';
import { useGear } from '../../voice/useGear';
import { MicLevel } from '../interview/RoomScreen';

export default function Practice() {
  const [params, setParams] = useSearchParams();
  const topic = params.get('topic') ?? '';
  const mistakes = params.get('mode') === 'mistakes';
  const { data: home, reload: reloadHome } = useApi<LearnHome>('/learn');
  /** Undefined while choosing, null when there is none. */
  const [question, setQuestion] = useState<PracticeQuestion | null | undefined>(undefined);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [marking, setMarking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [lesson, setLesson] = useState<{ topicId: string; data: LessonView | null; problem?: string } | null>(null);
  const [saying, setSaying] = useState(false);
  const attempt = useRef<string>(crypto.randomUUID());
  const asked = useRef(0);
  const voice = useRef<AbortController | null>(null);
  const resultAt = useRef<HTMLDivElement>(null);
  const gear = useGear();
  const add = useCallback((text: string) => setAnswer((a) => (a.trim() ? `${a.trim()} ${text}` : text)), []);
  const speech = useDictation(gear, add);
  const { cancel } = speech;

  useEffect(() => {
    warmUp().catch(() => undefined);
    return () => voice.current?.abort();
  }, []);

  const load = useCallback(async (skip?: string) => {
    const mine = ++asked.current;
    voice.current?.abort();
    cancel();
    setQuestion(undefined);
    setResult(null);
    setAnswer('');
    setProblem(null);
    attempt.current = crypto.randomUUID();
    const q = new URLSearchParams();
    if (topic) q.set('topic', topic);
    if (mistakes) q.set('mode', 'mistakes');
    if (skip) q.set('skip', skip);
    try {
      const r = await api.get<{ question: PracticeQuestion | null }>(`/practice?${q}`);
      if (mine === asked.current) setQuestion(r.question);
    } catch (e) {
      if (mine !== asked.current) return;
      setQuestion(null);
      setProblem(words(e));
    }
  }, [topic, mistakes, cancel]);
  useEffect(() => void load(), [load]);

  const hear = async () => {
    if (saying) return voice.current?.abort();
    const stop = new AbortController();
    voice.current = stop;
    setSaying(true);
    setProblem(null);
    try {
      const sound = await gear.openSound();
      if (!sound) throw new Error('This browser cannot play sound here.');
      await speakQuestion(sound, question!.id, stop.signal);
    } catch (e) {
      if (!stop.signal.aborted) setProblem(words(e));
    } finally {
      if (voice.current === stop) setSaying(false);
    }
  };
  const submit = async () => {
    setMarking(true);
    setProblem(null);
    try {
      const r = await api.post<PracticeResult>('/practice', { attemptId: attempt.current, questionId: question!.id, answer });
      setResult(r);
      setCount((n) => n + 1);
      void reloadHome();
      setTimeout(() => resultAt.current?.focus(), 0);
    } catch (e) {
      setProblem(words(e));
    } finally {
      setMarking(false);
    }
  };
  const again = () => {
    attempt.current = crypto.randomUUID();
    setResult(null);
    setAnswer('');
    setProblem(null);
  };
  const teach = async () => {
    const { topicId } = question!;
    if (lesson?.topicId === topicId && lesson.data) return setLesson(null);
    setLesson({ topicId, data: null });
    try {
      const data = await api.get<LessonView>(`/learn/lessons/${encodeURIComponent(topicId)}`);
      setLesson((l) => (l?.topicId === topicId ? { topicId, data } : l));
    } catch (e) {
      setLesson((l) => (l?.topicId === topicId ? { topicId, data: null, problem: words(e) } : l));
    }
  };

  const shown = question && lesson?.topicId === question.topicId ? lesson : null;
  const talking = speech.state === 'on';
  return (
    <Shell width="narrow" title="Practice">
      <PageTitle
        back={{ to: '/training', label: 'Training ground' }}
        note="Answer aloud or type. You are marked at once, and each answer decides what comes next."
        actions={
          <Select aria-label="What to practise" value={mistakes ? '#mistakes' : topic} onChange={(e) => setParams(e.target.value === '#mistakes' ? { mode: 'mistakes' } : e.target.value ? { topic: e.target.value } : {})} className="max-w-[260px]">
            <option value="">What I need most</option>
            <option value="#mistakes">My mistakes{home ? ` (${home.mistakes})` : ''}</option>
            {(['technical', 'core', 'hr'] as const).map((r) => <optgroup key={r} label={ROUND[r]}>{home?.topics.filter((t) => t.round === r).map((t) => <option key={t.id} value={t.id}>{sentence(t.name)}</option>)}</optgroup>)}
          </Select>
        }
      >
        Practice
      </PageTitle>

      {question === undefined && <Loading label="Choosing a question" />}
      {question === null && (problem ? <Problem message={problem} onRetry={() => void load()} /> : (
        <Stage className="mt-6">
          <h2 className="text-[17px] font-semibold">{mistakes ? 'No mistakes left to go over' : 'No questions here yet'}</h2>
          <p className="mt-2 text-[15px] text-calm">{mistakes ? 'You have since scored 3 or more on every question you got wrong.' : 'Choose another topic, or let NERV choose for you.'}</p>
          <Button className="mt-5" onClick={() => setParams({})}>Choose for me</Button>
        </Stage>
      ))}

      {question && (
        <Stage key={question.id} className="mt-6">
          <p className="text-[14px] text-calm">{sentence(question.topic)}{question.lastMark !== null && !result && `, you scored ${question.lastMark} of 4 last time`}</p>
          <h2 className="mt-2 max-w-[34ch] font-montserrat text-[22px] font-bold leading-[1.3] tracking-[-0.01em]">{question.text}</h2>
          {question.remember && !result && <p className="mt-3 max-w-[58ch] border-l-2 border-warning/70 pl-3 text-[14px] leading-[1.5] text-calm"><span className="font-semibold text-white">On this topic before: </span>{question.remember}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" leftIcon={saying ? <Square size={13} aria-hidden /> : <Volume2 size={15} aria-hidden />} disabled={speech.state !== 'off'} onClick={() => void hear()}>{saying ? 'Stop' : 'Hear it'}</Button>
            <Button size="sm" variant="ghost" aria-expanded={Boolean(shown?.data)} loading={Boolean(shown && !shown.data && !shown.problem)} onClick={() => void teach()}>{shown?.data ? 'Hide the lesson' : 'Teach me first'}</Button>
          </div>
          {shown?.problem && <p role="alert" className="mt-4 text-[14px] text-calm">{shown.problem}</p>}
          {shown?.data && (
            <div className="mt-5 border-l-2 border-white/30 pl-4 sm:pl-5">
              <LessonBody lesson={{ ...shown.data, body: '' }} className="!text-[15px] !leading-[1.6] [&>p:first-child]:!text-[16px]" />
              {!shown.data.checked && <p className="mt-4 text-[13px] text-calm-faint">Written by AI. A teacher has not checked it yet.</p>}
            </div>
          )}

          {!result ? (
            <div className="mt-6">
              <Textarea label="Your answer" value={answer} onChange={(e) => setAnswer(e.target.value)} rows={3} className="max-h-[45dvh] [field-sizing:content] sm:min-h-[140px]" maxLength={6000} disabled={marking} placeholder={talking ? 'Speak now' : 'Press Speak, or type here'} />
              {/* In place of the live words, so that a phone shows it without scrolling. */}
              <Wrong className="mt-2">{speech.problem}</Wrong>
              <p className={cn('mt-2 min-h-[1.5em] text-[15px] leading-[1.5] text-calm', !speech.interim && 'text-calm-faint', speech.problem && 'hidden')} aria-live="polite">
                {speech.state === 'opening' ? 'Turning on your microphone' : speech.state === 'ending' ? 'Writing down the last words' : talking ? speech.interim || (gear.dead ? 'Nothing is coming through. Check that the microphone is not muted.' : 'Listening') : ''}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {talking || speech.state === 'ending' ? (
                  <Button variant="secondary" loading={speech.state === 'ending'} leftIcon={<Square size={14} aria-hidden />} onClick={() => void speech.end()}>I have finished</Button>
                ) : (
                  <Button variant="secondary" loading={speech.state === 'opening'} disabled={marking} leftIcon={<Mic size={16} aria-hidden />} onClick={() => { voice.current?.abort(); void speech.start(question.id); }}>{answer ? 'Add more' : 'Speak'}</Button>
                )}
                {talking && <MicLevel gear={gear} on className="!min-w-0 !flex-none !flex-row !px-0" />}
                <Button loading={marking} disabled={!answer.trim() || speech.state !== 'off'} onClick={() => void submit()}>Mark my answer</Button>
                <Button variant="ghost" disabled={marking || speech.state !== 'off'} onClick={() => void load(question.id)}>Skip</Button>
              </div>
            </div>
          ) : (
            <div ref={resultAt} tabIndex={-1} className="mt-7 border-t border-white/10 pt-6 outline-none">
              <p className={cn('text-[20px] font-semibold', markColour(result.mark))}>{result.mark} of 4: {markWord(result).toLowerCase()}</p>
              <p className="mt-2 max-w-[62ch] text-[15px] leading-[1.6] text-white/90">{result.reason}</p>
              <h3 className="mt-5 text-[14px] font-semibold text-calm">A better answer</h3>
              <p className="mt-1 max-w-[62ch] border-l-2 border-white/30 pl-4 text-[15px] leading-[1.6]">{result.better}</p>
              <details className="mt-4 text-[14px] text-calm"><summary className="w-fit cursor-pointer list-none rounded underline-offset-4 hover:text-white hover:underline">What you said</summary><p className="mt-2 max-w-[62ch] whitespace-pre-line leading-[1.6]">{answer}</p></details>
              {result.standing && (
                <p className="mt-4 text-[14px] text-calm">
                  {sentence(question.topic)}: <span className={STANDING[result.standing].className}>{STANDING[result.standing].label.toLowerCase()}</span>
                  {result.counted === false && '. A second try on the same day is for practice and does not change this.'}
                </p>
              )}
              <div className="mt-6 flex flex-wrap gap-3">
                <Button rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => void load(question.id)}>Next question</Button>
                <Button variant="secondary" onClick={again}>Say it again, better</Button>
              </div>
            </div>
          )}
          <Wrong className="mt-4">{problem}</Wrong>
        </Stage>
      )}
      {count > 0 && <p className="mt-4 font-cursive text-[20px] text-calm">{count === 1 ? 'One answer done' : `${count} answers done`}, keep going</p>}
    </Shell>
  );
}
