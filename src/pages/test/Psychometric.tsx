/** Interactive Psychometric Prep: 16PF Maritime Personality Profile (48 statements) & Shipboard SJT (12 scenarios). */
import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Brain,
  CheckCircle2,
  Compass,
  History,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  PF_QUESTIONS,
  SJT_SCENARIOS,
  type PfResult,
  type SjtOption,
  type SjtResult,
} from '../../../shared/psychometric';
import type { PsychometricAttemptView, PsychometricHome } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { PageTitle, Quiet, Section, Wrong, day, pending } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Button, useToast } from '../../components/ui';
import { IconTile, Pill, RadialRing, STAGE_GLOW, SegmentedBar } from '../../components/visual';
import { cn } from '../../lib/cn';

type Mode = 'hub' | '16pf' | 'sjt' | 'result';

const LIKERT = [
  { v: 1, label: 'Strongly disagree', short: '1' },
  { v: 2, label: 'Disagree', short: '2' },
  { v: 3, label: 'Neutral', short: '3' },
  { v: 4, label: 'Agree', short: '4' },
  { v: 5, label: 'Strongly agree', short: '5' },
] as const;

const PF_PAGE_SIZE = 8;

export default function Psychometric() {
  const home = useApi<PsychometricHome>('/prep/psychometric');
  const submitAction = useAction();
  const toast = useToast();

  const [mode, setMode] = useState<Mode>('hub');
  const [pfAnswers, setPfAnswers] = useState<Record<string, number>>({});
  const [pfPage, setPfPage] = useState(0);
  const [sjtAnswers, setSjtAnswers] = useState<Record<string, SjtOption['id']>>({});
  const [sjtIndex, setSjtIndex] = useState(0);
  const [selected, setSelected] = useState<PsychometricAttemptView | null>(null);

  const pfTotalPages = Math.ceil(PF_QUESTIONS.length / PF_PAGE_SIZE);
  const pfSlice = PF_QUESTIONS.slice(pfPage * PF_PAGE_SIZE, (pfPage + 1) * PF_PAGE_SIZE);
  const pfDone = Object.keys(pfAnswers).length;
  const sjtDone = Object.keys(sjtAnswers).length;

  const start16pf = () => {
    setPfAnswers({});
    setPfPage(0);
    setMode('16pf');
  };

  const startSjt = () => {
    setSjtAnswers({});
    setSjtIndex(0);
    setMode('sjt');
  };

  const submit16pf = () => {
    if (pfDone < PF_QUESTIONS.length) {
      toast.error(`Answer all ${PF_QUESTIONS.length} statements (${PF_QUESTIONS.length - pfDone} left).`);
      return;
    }
    void submitAction.run(async () => {
      const r = await api.post<{ attempt: PsychometricAttemptView }>('/prep/psychometric', {
        kind: '16pf',
        answers: pfAnswers,
      });
      setSelected(r.attempt);
      setMode('result');
      void home.reload();
      toast.success('16PF profile generated.');
    });
  };

  const submitSjt = () => {
    if (sjtDone < SJT_SCENARIOS.length) {
      toast.error(`Answer all ${SJT_SCENARIOS.length} scenarios (${SJT_SCENARIOS.length - sjtDone} left).`);
      return;
    }
    void submitAction.run(async () => {
      const r = await api.post<{ attempt: PsychometricAttemptView }>('/prep/psychometric', {
        kind: 'sjt',
        answers: sjtAnswers,
      });
      setSelected(r.attempt);
      setMode('result');
      void home.reload();
      toast.success('Shipboard SJT graded.');
    });
  };

  if (mode === 'result' && selected) {
    return (
      <Shell width="read" title={selected.kind === '16pf' ? '16PF Maritime Profile' : 'Shipboard SJT Report'}>
        <PageTitle
          back={{ to: '/test', label: 'Written test' }}
          note={`Completed ${day(selected.createdAt)} · Coaching profile (not an official pass/fail gate)`}
          actions={
            <Button size="sm" variant="secondary" leftIcon={<RotateCcw size={14} />} onClick={() => setMode('hub')}>
              All psychometric tests
            </Button>
          }
        >
          {selected.kind === '16pf' ? '16PF Maritime Personality Profile' : 'Shipboard Situational Judgement Report'}
        </PageTitle>

        {selected.kind === '16pf' ? (
          <PfReportView attempt={selected} result={selected.scores as PfResult} onRetake={start16pf} />
        ) : (
          <SjtReportView attempt={selected} result={selected.scores as SjtResult} onRetake={startSjt} />
        )}
      </Shell>
    );
  }

  if (mode === '16pf') {
    const pageComplete = pfSlice.every((q) => pfAnswers[q.id] !== undefined);
    return (
      <Shell width="read" title="16PF Maritime Profile">
        <PageTitle
          note={`Page ${pfPage + 1} of ${pfTotalPages} · ${pfDone}/${PF_QUESTIONS.length} answered · Answer honestly — consistency & perfectionism are checked`}
          actions={
            <Button size="sm" variant="ghost" onClick={() => setMode('hub')}>Exit</Button>
          }
        >
          16PF Maritime Personality Inventory
        </PageTitle>

        <div className="mt-4">
          <SegmentedBar value={pfDone} max={PF_QUESTIONS.length} segments={12} tone="violet" label="16PF progress" />
        </div>

        <ol className="mt-5 space-y-3">
          {pfSlice.map((q, idx) => {
            const globalNum = pfPage * PF_PAGE_SIZE + idx + 1;
            const val = pfAnswers[q.id];
            return (
              <li key={q.id} className="rounded-[15px] border border-border bg-surface p-4 shadow-[var(--lift)] sm:p-5">
                <p className="text-[14.5px] font-medium leading-[1.55] text-white sm:text-[15.5px]">
                  <span className="tnum mr-2 text-[12.5px] font-semibold text-calm-faint">{globalNum}.</span>
                  {q.text}
                </p>
                <div className="mt-3.5 grid grid-cols-5 gap-1.5 sm:gap-2">
                  {LIKERT.map((opt) => {
                    const picked = val === opt.v;
                    return (
                      <button
                        key={opt.v}
                        type="button"
                        aria-pressed={picked}
                        onClick={() => setPfAnswers((prev) => ({ ...prev, [q.id]: opt.v }))}
                        className={cn(
                          'flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition-all',
                          picked
                            ? 'border-accent bg-accent text-accent-on shadow-sm'
                            : 'border-border bg-primary/50 text-calm hover:border-border-strong hover:text-white',
                        )}
                      >
                        <span className="tnum text-[13px] font-bold">{opt.short}</span>
                        <span className="mt-0.5 hidden text-[10.5px] leading-tight sm:block">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex justify-between text-[10.5px] text-calm-faint sm:hidden">
                  <span>Strongly disagree</span>
                  <span>Strongly agree</span>
                </div>
              </li>
            );
          })}
        </ol>

        <Wrong className="mt-4">{submitAction.problem}</Wrong>

        <div className="mt-6 flex items-center justify-between gap-3">
          <Button variant="secondary" disabled={pfPage === 0} leftIcon={<ArrowLeft size={15} />} onClick={() => { setPfPage((p) => p - 1); window.scrollTo(0, 0); }}>
            Previous
          </Button>
          {pfPage < pfTotalPages - 1 ? (
            <Button
              disabled={!pageComplete}
              rightIcon={<ArrowRight size={15} />}
              onClick={() => { setPfPage((p) => p + 1); window.scrollTo(0, 0); }}
            >
              Next 8 statements
            </Button>
          ) : (
            <Button loading={submitAction.busy} disabled={pfDone < PF_QUESTIONS.length} onClick={submit16pf}>
              Generate 16PF Profile
            </Button>
          )}
        </div>
      </Shell>
    );
  }

  if (mode === 'sjt') {
    const sc = SJT_SCENARIOS[sjtIndex]!;
    const picked = sjtAnswers[sc.id];
    return (
      <Shell width="read" title="Shipboard Situational Judgement Test">
        <PageTitle
          note={`Scenario ${sjtIndex + 1} of ${SJT_SCENARIOS.length} · ${sjtDone} answered`}
          actions={<Button size="sm" variant="ghost" onClick={() => setMode('hub')}>Exit</Button>}
        >
          Maritime Situational Judgement (SJT)
        </PageTitle>

        <div className="mt-4">
          <SegmentedBar value={sjtDone} max={SJT_SCENARIOS.length} segments={12} tone="blue" label="SJT progress" />
        </div>

        <div className="mt-5 rounded-[18px] border border-border bg-surface p-5 shadow-[var(--lift)] sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="blue">{sc.category}</Pill>
            <span className="tnum text-[12px] font-medium text-calm">Scenario {sjtIndex + 1}/{SJT_SCENARIOS.length}</span>
          </div>
          <h2 className="mt-3 font-montserrat text-[19px] font-bold text-white">{sc.title}</h2>
          <p className="mt-2 text-[15.5px] leading-[1.6] text-white/90">{sc.situation}</p>

          <div className="mt-5 space-y-2.5">
            {sc.options.map((opt) => {
              const active = picked === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSjtAnswers((prev) => ({ ...prev, [sc.id]: opt.id }))}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-[13px] border px-4 py-3.5 text-left text-[14.5px] leading-[1.55] transition-all',
                    active
                      ? 'border-accent bg-[rgb(var(--tint-violet))] text-white ring-1 ring-accent/30'
                      : 'border-border bg-primary/45 text-white/90 hover:border-border-strong hover:bg-primary/80',
                  )}
                >
                  <span className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-montserrat text-[12px] font-bold uppercase', active ? 'border-accent bg-accent text-accent-on' : 'border-border-strong bg-surface text-calm')}>
                    {opt.id}
                  </span>
                  <span className="flex-1">{opt.text}</span>
                </button>
              );
            })}
          </div>

          <Wrong className="mt-4">{submitAction.problem}</Wrong>

          <div className="mt-6 flex items-center justify-between gap-2 border-t border-border pt-4">
            <Button variant="secondary" disabled={sjtIndex === 0} leftIcon={<ArrowLeft size={15} />} onClick={() => setSjtIndex((i) => i - 1)}>
              Previous
            </Button>
            {sjtIndex < SJT_SCENARIOS.length - 1 ? (
              <Button disabled={!picked} rightIcon={<ArrowRight size={15} />} onClick={() => setSjtIndex((i) => i + 1)}>
                Next scenario
              </Button>
            ) : (
              <Button loading={submitAction.busy} disabled={sjtDone < SJT_SCENARIOS.length} onClick={submitSjt}>
                Finish & see rationales
              </Button>
            )}
          </div>
        </div>
      </Shell>
    );
  }

  // Hub Mode
  const attempts = home.data?.attempts ?? [];
  return (
    <Shell title="Psychometric Prep">
      <PageTitle
        back={{ to: '/test', label: 'Written test' }}
        note="Built for SIMS/ESM (16PF), Anglo-Eastern, GEIMS, MSC, and Fleet Management sponsorship screening."
      >
        Psychometric Prep (16PF & SJT)
      </PageTitle>

      {pending(home) ?? (
        <>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {/* 16PF Card */}
            <div className="flex flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--lift)]">
              <div className={cn('art-stage relative border-b p-5 sm:p-6 after:pointer-events-none after:absolute after:inset-0', STAGE_GLOW.violet)}>
                <div className="relative z-10 flex items-start justify-between gap-3">
                  <IconTile icon={Brain} tone="violet" size="md" />
                  <Pill tone="violet">48 statements · ~10 min</Pill>
                </div>
                <h2 className="relative z-10 mt-3.5 font-montserrat text-[19px] font-bold text-white">16PF Maritime Personality Profile</h2>
                <p className="relative z-10 mt-1.5 text-[13.5px] leading-[1.5] text-calm">
                  Measures 8 core sea-readiness dimensions plus built-in consistency and impression-management (&ldquo;faking-good&rdquo;) checks — just like SIMS/ESM and Anglo-Eastern.
                </p>
              </div>
              <div className="flex flex-1 flex-col justify-between p-5">
                <ul className="space-y-1.5 text-[13px] text-calm">
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-[rgb(var(--hue-violet))]" />Emotional Stability, SOP Discipline & Safety Speak-Up</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-[rgb(var(--hue-violet))]" />Cross-checks contradictory answers automatically</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-[rgb(var(--hue-violet))]" />Warns if you over-polish (&ldquo;never make a mistake&rdquo;)</li>
                </ul>
                <Button className="mt-5 w-full" rightIcon={<ArrowRight size={15} />} onClick={start16pf}>
                  Start 16PF Assessment
                </Button>
              </div>
            </div>

            {/* SJT Card */}
            <div className="flex flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--lift)]">
              <div className={cn('art-stage relative border-b p-5 sm:p-6 after:pointer-events-none after:absolute after:inset-0', STAGE_GLOW.blue)}>
                <div className="relative z-10 flex items-start justify-between gap-3">
                  <IconTile icon={Compass} tone="blue" size="md" />
                  <Pill tone="blue">12 scenarios · ~12 min</Pill>
                </div>
                <h2 className="relative z-10 mt-3.5 font-montserrat text-[19px] font-bold text-white">Shipboard Situational Judgement (SJT)</h2>
                <p className="relative z-10 mt-1.5 text-[13.5px] leading-[1.5] text-calm">
                  Realistic deck, bridge, and engine-room dilemmas testing Stop Work Authority, MARPOL ethics, chain of command, and watchkeeping composure.
                </p>
              </div>
              <div className="flex flex-1 flex-col justify-between p-5">
                <ul className="space-y-1.5 text-[13px] text-calm">
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-[rgb(var(--hue-blue))]" />Enclosed space entry, SOPEP oil spill & fatigue scenarios</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-[rgb(var(--hue-blue))]" />Flags unsafe decisions immediately with STCW/SOLAS rationale</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-[rgb(var(--hue-blue))]" />Great warm-up for HR & behavioural sponsorship panels</li>
                </ul>
                <Button variant="secondary" className="mt-5 w-full" rightIcon={<ArrowRight size={15} />} onClick={startSjt}>
                  Start Shipboard SJT
                </Button>
              </div>
            </div>
          </div>

          <Section title="Your past reports" note={attempts.length ? `${attempts.length} completed` : undefined}>
            {attempts.length ? (
              <ul className="space-y-2.5">
                {attempts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                    <div className="flex items-center gap-3">
                      <IconTile icon={a.kind === '16pf' ? Brain : Compass} tone={a.kind === '16pf' ? 'violet' : 'blue'} size="sm" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14.5px] font-semibold text-white">
                            {a.kind === '16pf' ? '16PF Maritime Profile' : 'Shipboard SJT'}
                          </span>
                          <Pill tone={a.overall >= 75 ? 'emerald' : a.overall >= 55 ? 'blue' : 'amber'} className="tnum">
                            {a.overall}%
                          </Pill>
                          {a.consistency !== null && <Pill tone={a.consistency >= 70 ? 'emerald' : 'amber'} className="tnum">{a.consistency}% consistent</Pill>}
                          {a.desirabilityFlag && (
                            <Pill tone="amber" icon={AlertTriangle}>
                              {a.kind === '16pf' ? 'Over-polished' : 'Unsafe choice'}
                            </Pill>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-[12.5px] text-calm">{a.summary}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-calm-faint">{day(a.createdAt)}</span>
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<History size={13} />}
                        onClick={() => { setSelected(a); setMode('result'); }}
                      >
                        View
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Quiet>No psychometric assessments taken yet. Start with the 16PF profile or Shipboard SJT above.</Quiet>
            )}
          </Section>
        </>
      )}
    </Shell>
  );
}

function PfReportView({ attempt, result, onRetake }: { attempt: PsychometricAttemptView; result: PfResult; onRetake: () => void }) {
  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-[18px] border border-border bg-surface p-5 shadow-[var(--lift)] sm:p-6">
        <div className="flex flex-wrap items-center gap-6">
          <RadialRing
            value={result.overall}
            max={100}
            size={88}
            stroke={8}
            tone={result.overall >= 75 ? 'emerald' : result.overall >= 55 ? 'blue' : 'amber'}
            center={<span className="text-[20px]">{result.overall}%</span>}
            label="Maritime trait alignment"
          />
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={result.consistency >= 70 ? 'emerald' : 'amber'} icon={result.consistency >= 70 ? ShieldCheck : ShieldAlert} className="tnum">
                Consistency {result.consistency}%
              </Pill>
              <Pill tone={result.desirabilityFlag ? 'amber' : 'emerald'} icon={result.desirabilityFlag ? AlertTriangle : Sparkles}>
                {result.desirabilityFlag ? 'Faking-good alert' : 'Authentic responses'}
              </Pill>
            </div>
            <p className="text-[14px] leading-[1.6] text-calm">{attempt.summary}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {result.traits.map((t) => (
          <div key={t.id} className="rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14.5px] font-semibold text-white">{t.name}</h3>
              <div className="flex items-center gap-1.5">
                <span className="tnum text-[12px] font-semibold text-calm">STEN {t.sten}/10</span>
                <Pill tone={t.band === 'strong' ? 'emerald' : t.band === 'balanced' ? 'blue' : 'amber'} className="tnum">
                  {t.percent}%
                </Pill>
              </div>
            </div>
            <div className="mt-2.5">
              <SegmentedBar
                value={t.percent}
                max={100}
                segments={10}
                tone={t.band === 'strong' ? 'emerald' : t.band === 'balanced' ? 'blue' : 'amber'}
                label={t.name}
              />
            </div>
            <p className="mt-2.5 text-[12.5px] leading-[1.5] text-calm">{t.tip}</p>
          </div>
        ))}
      </div>

      <div className="flex justify-end">
        <Button variant="secondary" leftIcon={<RotateCcw size={14} />} onClick={onRetake}>Retake 16PF</Button>
      </div>
    </div>
  );
}

function SjtReportView({ attempt, result, onRetake }: { attempt: PsychometricAttemptView; result: SjtResult; onRetake: () => void }) {
  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-[18px] border border-border bg-surface p-5 shadow-[var(--lift)] sm:p-6">
        <div className="flex flex-wrap items-center gap-6">
          <RadialRing
            value={result.overall}
            max={100}
            size={88}
            stroke={8}
            tone={result.unsafeCount > 0 ? 'amber' : result.overall >= 75 ? 'emerald' : 'blue'}
            center={<span className="text-[20px]">{result.overall}%</span>}
            label="SJT score"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone="emerald" className="tnum">{result.bestCount}/{result.items.length} best choices</Pill>
              <Pill tone="slate" className="tnum">{result.points}/{result.maxPoints} pts</Pill>
              {result.unsafeCount > 0 ? (
                <Pill tone="rose" icon={ShieldAlert} className="tnum">{result.unsafeCount} unsafe response{result.unsafeCount === 1 ? '' : 's'}</Pill>
              ) : (
                <Pill tone="emerald" icon={ShieldCheck}>Zero unsafe decisions</Pill>
              )}
            </div>
            <p className="text-[14px] leading-[1.6] text-calm">{attempt.summary}</p>
          </div>
        </div>
      </div>

      <ol className="space-y-3">
        {result.items.map((item, idx) => (
          <li key={item.id} className="rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tnum text-[12px] font-semibold text-calm-faint">#{idx + 1}</span>
                <span className="text-[14.5px] font-semibold text-white">{item.title}</span>
                <Pill tone="slate">{item.category}</Pill>
              </div>
              <Pill tone={item.points === 3 ? 'emerald' : item.points === 2 ? 'blue' : item.points === 1 ? 'amber' : 'rose'}>
                {item.points === 3 ? 'Best (3/3)' : item.points === 2 ? 'Good (2/3)' : item.points === 1 ? 'Weak (1/3)' : 'Unsafe (0/3)'}
              </Pill>
            </div>
            <p className="mt-2 text-[13px] text-calm">
              You chose <strong className="uppercase text-white">{item.chosen ?? '—'}</strong> · Best answer: <strong className="uppercase text-[rgb(var(--hue-emerald))]">{item.best}</strong>
            </p>
            <p className="mt-1.5 rounded-lg border border-border bg-primary/40 px-3 py-2 text-[13px] leading-[1.55] text-calm">{item.feedback}</p>
          </li>
        ))}
      </ol>

      <div className="flex justify-end">
        <Button variant="secondary" leftIcon={<RotateCcw size={14} />} onClick={onRetake}>Retake SJT</Button>
      </div>
    </div>
  );
}
