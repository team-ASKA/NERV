/** Timed 300-word Maritime Sponsorship Essay Prep (Anglo-Eastern, SIMS/ESM, GEIMS, MSC) with instant feedback. */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { countWords, type EssayCategory } from '../../../shared/essays';
import type { EssayAttemptView, EssayHome } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { PageTitle, Quiet, Section, Stage, Wrong, day, pending, textLink } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Button, Textarea, useToast } from '../../components/ui';
import { BannerArt, IconTile, Pill, RadialRing, STAGE_GLOW, SegmentedBar } from '../../components/visual';
import { cn } from '../../lib/cn';

const CATEGORY_LABEL: Record<EssayCategory | 'all', string> = {
  all: 'All topics',
  motivation: 'Motivation',
  safety: 'Safety',
  leadership: 'Leadership',
  life_at_sea: 'Life at sea',
  industry: 'Industry',
};

const fmtTimer = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export default function Essay() {
  const [params] = useSearchParams();
  const companyFilter = params.get('company')?.trim().toLowerCase() || '';
  const home = useApi<EssayHome>('/prep/essays');
  const submitAction = useAction();
  const toast = useToast();

  const [category, setCategory] = useState<EssayCategory | 'all'>('all');
  const [activePromptId, setActivePromptId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [pasted, setPasted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [running, setRunning] = useState(false);
  const [viewing, setViewing] = useState<EssayAttemptView | null>(null);

  const prompts = useMemo(() => home.data?.prompts ?? [], [home.data?.prompts]);
  const attempts = home.data?.attempts ?? [];

  const filteredPrompts = useMemo(() => {
    const byCat = prompts.filter((p) => category === 'all' || p.category === category);
    if (!companyFilter) return byCat;
    const byCompany = byCat.filter((p) => p.companies.includes(companyFilter));
    return byCompany.length > 0 ? byCompany : byCat;
  }, [prompts, category, companyFilter]);

  const activePrompt = prompts.find((p) => p.id === activePromptId) ?? null;

  useEffect(() => {
    if (!running || !activePrompt) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [running, activePrompt]);

  const startPrompt = (promptId: string) => {
    setActivePromptId(promptId);
    setBody('');
    setPasted(false);
    setShowHint(false);
    setElapsedSec(0);
    setRunning(true);
    setViewing(null);
    window.scrollTo(0, 0);
  };

  const wordCount = countWords(body);

  const submitEssay = () => {
    if (!activePrompt) return;
    if (wordCount < 40) {
      toast.error('Write at least 40 words before submitting (aim for 250–350 words).');
      return;
    }
    setRunning(false);
    void submitAction.run(async () => {
      const r = await api.post<{ attempt: EssayAttemptView }>('/prep/essays', {
        promptId: activePrompt.id,
        company: companyFilter || activePrompt.companies[0] || null,
        body,
        durationSec: elapsedSec,
        pasted,
      });
      setViewing(r.attempt);
      setActivePromptId(null);
      void home.reload();
      toast.success('Essay reviewed.');
    });
  };

  // --- Feedback Result View ---
  if (viewing) {
    const b = viewing.breakdown;
    const dims = [
      { label: 'Structure & clarity', score: b.structure, tone: 'violet' as const },
      { label: 'Maritime relevance', score: b.relevance, tone: 'blue' as const },
      { label: 'Grammar & expression', score: b.grammar, tone: 'cyan' as const },
      { label: 'Honesty & maturity', score: b.maturity, tone: 'emerald' as const },
    ];
    return (
      <Shell width="read" title={`Essay review: ${viewing.promptTitle}`}>
        <PageTitle
          back={{ to: '/test', label: 'Written test' }}
          note={`${viewing.wordCount} words · ${Math.max(1, Math.round(viewing.durationSec / 60))} min · ${day(viewing.createdAt)}`}
          actions={
            <Button size="sm" variant="secondary" leftIcon={<RotateCcw size={14} />} onClick={() => setViewing(null)}>
              All topics
            </Button>
          }
        >
          {viewing.promptTitle}
        </PageTitle>

        <div className="mt-6 space-y-6">
          <Stage>
            <div className="flex flex-wrap items-center gap-5">
              <RadialRing
                value={viewing.score}
                max={100}
                size={80}
                stroke={7}
                tone={viewing.score >= 78 ? 'emerald' : viewing.score >= 58 ? 'blue' : 'amber'}
                center={<span className="text-[18px]">{viewing.score}%</span>}
                label="Essay score"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={viewing.wordCount >= 250 && viewing.wordCount <= 350 ? 'emerald' : 'slate'} className="tnum">
                    {viewing.wordCount} words
                  </Pill>
                  {viewing.pasted && <Pill tone="amber" icon={AlertTriangle}>Paste noted</Pill>}
                </div>
                <p className="text-[14.5px] leading-[1.6] text-white/90">{viewing.feedback.summary}</p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 border-t border-border pt-5 sm:grid-cols-2">
              {dims.map((d) => (
                <div key={d.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-medium text-white">{d.label}</span>
                    <span className="tnum font-semibold text-calm">{d.score}/10</span>
                  </div>
                  <SegmentedBar value={d.score} max={10} segments={10} tone={d.tone} label={d.label} />
                </div>
              ))}
            </div>
          </Stage>

          <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
            <div className="divide-y divide-border">
              <div className="p-4 sm:p-5">
                <h3 className="text-[14px] font-semibold text-white">What worked</h3>
                <ul className="mt-2 space-y-1.5 text-[13.5px] leading-[1.55] text-calm">
                  {viewing.feedback.strengths.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
              <div className="p-4 sm:p-5">
                <h3 className="text-[14px] font-semibold text-white">What to tighten</h3>
                <ul className="mt-2 space-y-1.5 text-[13.5px] leading-[1.55] text-calm">
                  {viewing.feedback.improvements.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
              {viewing.feedback.rewriteTip && (
                <div className="p-4 sm:p-5">
                  <h3 className="text-[14px] font-semibold text-white">Next draft focus</h3>
                  <p className="mt-1.5 text-[13.5px] leading-[1.55] text-calm">{viewing.feedback.rewriteTip}</p>
                </div>
              )}
            </div>
          </div>

          <Section title="Your draft">
            <div className="rounded-[14px] border border-border bg-surface p-5">
              <p className="whitespace-pre-line text-[14.5px] leading-[1.7] text-white/90">{viewing.body}</p>
            </div>
          </Section>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setViewing(null)}>All topics</Button>
            <Button onClick={() => startPrompt(viewing.promptId)}>Write again</Button>
          </div>
        </div>
      </Shell>
    );
  }

  // --- Timed Writing Desk ---
  if (activePrompt) {
    const remaining = Math.max(0, activePrompt.minutes * 60 - elapsedSec);
    const inTarget = wordCount >= activePrompt.targetMin && wordCount <= activePrompt.targetMax;
    const tooLong = wordCount > activePrompt.targetMax;
    return (
      <Shell width="read" title={activePrompt.title}>
        <PageTitle
          note={`Target ${activePrompt.targetMin}–${activePrompt.targetMax} words · ${activePrompt.minutes} minutes`}
          actions={
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'tnum inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-semibold',
                  remaining < 120 ? 'border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))] text-[rgb(var(--hue-rose))]' : 'border-border bg-surface text-white',
                )}
              >
                <Clock size={13} aria-hidden />
                {fmtTimer(remaining)}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setRunning((r) => !r)} aria-label={running ? 'Pause timer' : 'Resume timer'}>
                {running ? <Pause size={14} /> : <Play size={14} />}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setRunning(false); setActivePromptId(null); }}>
                Cancel
              </Button>
            </div>
          }
        >
          {activePrompt.title}
        </PageTitle>

        <div className="mt-5 rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)] sm:p-6">
          <p className="text-[15px] leading-[1.6] text-white/95">{activePrompt.prompt}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setShowHint((h) => !h)} className={cn(textLink, '!text-[12.5px]')}>
              {showHint ? 'Hide hint' : 'Show evaluator hint'}
            </button>
            <div className="flex items-center gap-2">
              <Pill tone={inTarget ? 'emerald' : tooLong ? 'amber' : 'slate'} className="tnum">
                {wordCount} / {activePrompt.targetMin}–{activePrompt.targetMax} words
              </Pill>
              {pasted && <Pill tone="amber" icon={AlertTriangle}>Paste noted</Pill>}
            </div>
          </div>

          {showHint && (
            <p className="mt-2.5 rounded-xl border border-border bg-primary/45 px-3.5 py-2.5 text-[13px] leading-[1.55] text-calm">
              {activePrompt.hint}
            </p>
          )}

          <div className="mt-3">
            <SegmentedBar
              value={Math.min(wordCount, activePrompt.targetMax)}
              max={activePrompt.targetMax}
              segments={10}
              tone={inTarget ? 'emerald' : tooLong ? 'amber' : 'blue'}
              label="Word count target"
            />
          </div>

          <Textarea
            rows={12}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onPaste={() => setPasted(true)}
            placeholder="Write in 3–4 short paragraphs: your stance, two real examples or habits, and a steady closing."
            className="mt-4 font-sans text-[15px] leading-[1.7]"
          />

          <Wrong className="mt-3">{submitAction.problem}</Wrong>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12.5px] text-calm-faint">Type directly — sponsorship exams disable paste.</span>
            <Button loading={submitAction.busy} disabled={wordCount < 40} rightIcon={<ArrowRight size={15} />} onClick={submitEssay}>
              Submit for review
            </Button>
          </div>
        </div>
      </Shell>
    );
  }

  // --- Prompt Hub --- matches TestHome's hero & cards
  return (
    <Shell title="300-word essay">
      <PageTitle
        back={{ to: '/test', label: 'Written test' }}
        note="Timed 20-minute sponsorship essays in the style of Anglo-Eastern, SIMS/ESM, and GEIMS."
      >
        300-word essay
      </PageTitle>

      {pending(home) ?? (
        <>
          <div className="settle settle-1 mt-6 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--lift)]">
            <div className={cn('art-stage relative flex flex-wrap items-center justify-between gap-4 overflow-hidden border-b px-5 py-5 sm:px-7 after:pointer-events-none after:absolute after:inset-0', STAGE_GLOW.violet)}>
              <div className="relative z-10 min-w-0 flex-1">
                <Pill tone="slate" icon={Clock} className="tnum">250–350 words · 20 min</Pill>
                <h2 className="mt-2.5 font-montserrat text-[21px] font-bold tracking-[-0.02em] text-white sm:text-[24px]">
                  Practise under the clock
                </h2>
                <p className="mt-1.5 max-w-[54ch] text-[14px] leading-[1.5] text-calm">
                  Each draft is checked for clarity, maritime grounding, grammar, and honest reflection — with concrete tips to sharpen your next attempt.
                </p>
              </div>
              <BannerArt kind="essay" className="relative z-10 hidden h-[88px] w-[88px] shrink-0 sm:block" />
            </div>
            {prompts[0] && (
              <div className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-7">
                <Button size="lg" rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => startPrompt((filteredPrompts[0] ?? prompts[0])!.id)}>
                  Start an essay
                </Button>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-1.5">
            {(Object.keys(CATEGORY_LABEL) as Array<EssayCategory | 'all'>).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                  category === cat ? 'border-border bg-primary text-white shadow-sm' : 'border-transparent text-calm hover:bg-surface hover:text-white',
                )}
              >
                {CATEGORY_LABEL[cat]}
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(filteredPrompts.length ? filteredPrompts : prompts).map((p) => {
              const past = attempts.filter((a) => a.promptId === p.id);
              const best = past.length ? Math.max(...past.map((a) => a.score)) : null;
              return (
                <div key={p.id} className="flex flex-col rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-calm">{CATEGORY_LABEL[p.category]}</span>
                    <div className="flex items-center gap-2">
                      {best !== null && <Pill tone="emerald" className="tnum">Best {best}%</Pill>}
                      <span className="tnum text-[12px] text-calm-faint">{p.minutes}m</span>
                    </div>
                  </div>
                  <h3 className="mt-2 text-[15px] font-semibold leading-snug text-white">{p.title}</h3>
                  <p className="mt-1 line-clamp-2 text-[13px] leading-[1.5] text-calm">{p.prompt}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3.5">
                    <span className="tnum text-[12px] text-calm-faint">{p.targetMin}–{p.targetMax} words</span>
                    <Button size="sm" variant="secondary" rightIcon={<ArrowRight size={13} aria-hidden />} onClick={() => startPrompt(p.id)}>
                      Write
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <Section title="Past essays">
            {attempts.length ? (
              <ul className="space-y-2">
                {attempts.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => setViewing(a)}
                      className="flex w-full items-center gap-3.5 rounded-[12px] border border-border bg-surface p-4 text-left shadow-[var(--lift)] transition-colors hover:border-border-strong"
                    >
                      <IconTile art="essay" size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14.5px] font-semibold text-white">{a.promptTitle}</span>
                        <span className="tnum block text-[12.5px] text-calm">{day(a.createdAt)} · {a.wordCount} words</span>
                      </span>
                      <span className="tnum shrink-0 text-[15px] font-bold text-white">{a.score}%</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Quiet>Your reviewed essays appear here after your first draft.</Quiet>
            )}
          </Section>
        </>
      )}
    </Shell>
  );
}
