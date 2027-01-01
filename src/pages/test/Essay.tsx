/** Timed 300-word Maritime Sponsorship Essay Prep (Anglo-Eastern, SIMS/ESM, GEIMS, MSC) with AI evaluation. */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FilePenLine,
  History,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { countWords, type EssayCategory } from '../../../shared/essays';
import type { EssayAttemptView, EssayHome } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { PageTitle, Quiet, Section, Wrong, day, pending } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Button, Textarea, useToast } from '../../components/ui';
import { IconTile, Pill, RadialRing, STAGE_GLOW, SegmentedBar } from '../../components/visual';
import { cn } from '../../lib/cn';

const CATEGORY_LABEL: Record<EssayCategory | 'all', string> = {
  all: 'All topics',
  motivation: 'Motivation',
  safety: 'Safety',
  leadership: 'Leadership',
  life_at_sea: 'Life at sea',
  industry: 'Maritime industry',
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
      toast.error('Write at least 40 words before requesting evaluation (aim for 250-350 words).');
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
      toast.success('Essay evaluated.');
    });
  };

  // --- Feedback Result View ---
  if (viewing) {
    const b = viewing.breakdown;
    const dims = [
      { label: 'Structure & Clarity', score: b.structure, tone: 'violet' as const },
      { label: 'Maritime Relevance', score: b.relevance, tone: 'blue' as const },
      { label: 'Grammar & Expression', score: b.grammar, tone: 'cyan' as const },
      { label: 'Honesty & Maturity', score: b.maturity, tone: 'emerald' as const },
    ];
    return (
      <Shell width="read" title={`Essay Review: ${viewing.promptTitle}`}>
        <PageTitle
          back={{ to: '/test', label: 'Written test' }}
          note={`${viewing.wordCount} words · ${Math.max(1, Math.round(viewing.durationSec / 60))} min · ${day(viewing.createdAt)}`}
          actions={
            <Button size="sm" variant="secondary" leftIcon={<RotateCcw size={14} />} onClick={() => setViewing(null)}>
              All essays
            </Button>
          }
        >
          {viewing.promptTitle}
        </PageTitle>

        <div className="mt-6 space-y-5">
          <div className="rounded-[18px] border border-border bg-surface p-5 shadow-[var(--lift)] sm:p-6">
            <div className="flex flex-wrap items-center gap-6">
              <RadialRing
                value={viewing.score}
                max={100}
                size={88}
                stroke={8}
                tone={viewing.score >= 78 ? 'emerald' : viewing.score >= 58 ? 'blue' : 'amber'}
                center={<span className="text-[20px]">{viewing.score}%</span>}
                label="Essay score"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={viewing.wordCount >= 250 && viewing.wordCount <= 350 ? 'emerald' : 'amber'} className="tnum">
                    {viewing.wordCount} words
                  </Pill>
                  <Pill tone="violet" icon={Sparkles}>
                    {viewing.modelUsed === 'rubric' ? 'Rubric check' : 'AI graded'}
                  </Pill>
                  {viewing.pasted && (
                    <Pill tone="amber" icon={AlertTriangle}>Paste detected</Pill>
                  )}
                </div>
                <p className="text-[14.5px] leading-[1.6] text-white/90">{viewing.feedback.summary}</p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 border-t border-border pt-5 sm:grid-cols-2">
              {dims.map((d) => (
                <div key={d.label} className="rounded-xl border border-border bg-primary/45 p-3.5">
                  <div className="mb-1.5 flex items-center justify-between text-[13px]">
                    <span className="font-medium text-white">{d.label}</span>
                    <span className="tnum font-bold text-white">{d.score}/10</span>
                  </div>
                  <SegmentedBar value={d.score} max={10} segments={10} tone={d.tone} label={d.label} />
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-[15px] border border-[rgb(var(--edge-emerald))] bg-surface p-4 shadow-[var(--lift)]">
              <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-[rgb(var(--hue-emerald))]">
                <CheckCircle2 size={15} /> What worked well
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-[13.5px] leading-[1.5] text-calm">
                {viewing.feedback.strengths.map((s, i) => <li key={i}>• {s}</li>)}
              </ul>
            </div>
            <div className="rounded-[15px] border border-[rgb(var(--edge-amber))] bg-surface p-4 shadow-[var(--lift)]">
              <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-[rgb(var(--hue-amber))]">
                <Lightbulb size={15} /> How to sharpen it
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-[13.5px] leading-[1.5] text-calm">
                {viewing.feedback.improvements.map((s, i) => <li key={i}>• {s}</li>)}
              </ul>
            </div>
          </div>

          {viewing.feedback.rewriteTip && (
            <div className="rounded-[15px] border border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))]/35 p-4">
              <span className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[rgb(var(--hue-violet))]">Rewrite tip</span>
              <p className="mt-1 text-[14px] leading-[1.55] text-white">{viewing.feedback.rewriteTip}</p>
            </div>
          )}

          <div className="rounded-[15px] border border-border bg-surface p-5">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.05em] text-calm">Your submitted draft</h3>
            <p className="mt-3 whitespace-pre-line text-[14.5px] leading-[1.7] text-white/90">{viewing.body}</p>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setViewing(null)}>Back to prompts</Button>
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
      <Shell width="read" title={`Essay: ${activePrompt.title}`}>
        <PageTitle
          note={`Target ${activePrompt.targetMin}-${activePrompt.targetMax} words · ${activePrompt.minutes} minutes · Anglo-Eastern / SIMS style`}
          actions={
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'tnum inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13.5px] font-bold',
                  remaining < 120 ? 'border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))] text-[rgb(var(--hue-rose))]' : 'border-border bg-surface text-white',
                )}
              >
                <Clock size={14} />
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

        <div className="mt-5 rounded-[18px] border border-border bg-surface p-5 shadow-[var(--lift)] sm:p-6">
          <p className="text-[15px] leading-[1.6] text-white/95">{activePrompt.prompt}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowHint((h) => !h)}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-accent hover:underline"
            >
              <Lightbulb size={13} />
              {showHint ? 'Hide evaluator hint' : 'Show evaluator hint'}
            </button>
            <div className="flex items-center gap-2">
              <Pill tone={inTarget ? 'emerald' : tooLong ? 'amber' : 'slate'} className="tnum">
                {wordCount} / {activePrompt.targetMin}-{activePrompt.targetMax} words
              </Pill>
              {pasted && <Pill tone="amber" icon={AlertTriangle}>Paste noted</Pill>}
            </div>
          </div>

          {showHint && (
            <p className="mt-2.5 rounded-xl border border-border bg-primary/50 px-3.5 py-2.5 text-[13px] leading-[1.55] text-calm">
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
            rows={13}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onPaste={() => setPasted(true)}
            placeholder="Write in 3-4 clear paragraphs: opening stance, two concrete examples or personal habits, and a calm takeaway..."
            className="mt-4 font-sans text-[15px] leading-[1.7]"
          />

          <Wrong className="mt-3">{submitAction.problem}</Wrong>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12.5px] text-calm-faint">
              Tip: Real CBT sponsorship essays disable copy-paste. Type directly to build speed.
            </span>
            <Button
              loading={submitAction.busy}
              disabled={wordCount < 40}
              leftIcon={<Sparkles size={15} />}
              onClick={submitEssay}
            >
              Evaluate essay
            </Button>
          </div>
        </div>
      </Shell>
    );
  }

  // --- Prompt Hub ---
  return (
    <Shell title="300-Word Essay Prep">
      <PageTitle
        back={{ to: '/test', label: 'Written test' }}
        note="Timed 20-minute maritime sponsorship essay practice (Anglo-Eastern, SIMS/ESM, GEIMS) with instant rubric + AI feedback."
      >
        300-Word Essay Prep
      </PageTitle>

      {pending(home) ?? (
        <>
          <div className={cn('art-stage relative mt-6 overflow-hidden rounded-[18px] border p-5 sm:p-6 after:pointer-events-none after:absolute after:inset-0', STAGE_GLOW.cyan)}>
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/90 px-2.5 py-0.5 text-[12px] font-semibold text-white">
                  <Sparkles size={12} className="text-[rgb(var(--hue-cyan))]" />
                  AI & Rubric Evaluated
                </span>
                <h2 className="mt-2 font-montserrat text-[19px] font-bold text-white">Pick a sponsorship topic and write under the 20-minute clock</h2>
                <p className="mt-1 max-w-[62ch] text-[13.5px] text-calm">
                  Graded on Structure, Maritime Relevance, Grammar & Expression, and Honesty/Maturity — with a specific rewrite tip for every draft.
                </p>
              </div>
              {prompts[0] && (
                <Button rightIcon={<ArrowRight size={15} />} onClick={() => startPrompt((filteredPrompts[0] ?? prompts[0])!.id)}>
                  Start random / top prompt
                </Button>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-1.5">
            {(Object.keys(CATEGORY_LABEL) as Array<EssayCategory | 'all'>).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={cn(
                  'rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
                  category === cat ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:border-border-strong hover:text-white',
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
                <div key={p.id} className="flex flex-col rounded-[15px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
                  <div className="flex items-start justify-between gap-2">
                    <Pill tone="blue">{CATEGORY_LABEL[p.category]}</Pill>
                    <div className="flex items-center gap-1.5">
                      {best !== null && <Pill tone="emerald" className="tnum">Best {best}%</Pill>}
                      <span className="tnum text-[11.5px] text-calm-faint">{p.minutes}m</span>
                    </div>
                  </div>
                  <h3 className="mt-2.5 text-[15px] font-semibold leading-snug text-white">{p.title}</h3>
                  <p className="mt-1 line-clamp-2 text-[12.5px] leading-[1.5] text-calm">{p.prompt}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
                    <span className="truncate text-[11.5px] text-calm-faint">
                      {p.targetMin}-{p.targetMax} words
                    </span>
                    <Button size="sm" rightIcon={<ArrowRight size={13} />} onClick={() => startPrompt(p.id)}>
                      Write
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <Section title="Your evaluated essays" note={attempts.length ? `${attempts.length} submitted` : undefined}>
            {attempts.length ? (
              <ul className="space-y-2.5">
                {attempts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                    <div className="flex items-center gap-3">
                      <IconTile icon={FilePenLine} tone="cyan" size="sm" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14.5px] font-semibold text-white">{a.promptTitle}</span>
                          <Pill tone={a.score >= 78 ? 'emerald' : a.score >= 58 ? 'blue' : 'amber'} className="tnum">{a.score}%</Pill>
                          <span className="tnum text-[12px] text-calm">{a.wordCount} words</span>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-[12.5px] text-calm">{a.feedback.summary}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-calm-faint">{day(a.createdAt)}</span>
                      <Button size="sm" variant="secondary" leftIcon={<History size={13} />} onClick={() => setViewing(a)}>
                        Review
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Quiet>No essays submitted yet. Pick any sponsorship topic above to write your first timed 300-word draft.</Quiet>
            )}
          </Section>
        </>
      )}
    </Shell>
  );
}
