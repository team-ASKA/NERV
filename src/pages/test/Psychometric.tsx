/** Interactive Psychometric Prep: 16PF Maritime Personality Profile (48 statements) & Shipboard SJT (12 scenarios). */
import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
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
import { PageTitle, Quiet, Section, Stage, Wrong, day, pending } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Button, useToast } from '../../components/ui';
import { BannerArt, IconTile, Pill, RadialRing, STAGE_GLOW, SegmentedBar } from '../../components/visual';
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
    window.scrollTo(0, 0);
  };

  const startSjt = () => {
    setSjtAnswers({});
    setSjtIndex(0);
    setMode('sjt');
    window.scrollTo(0, 0);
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
      toast.success('16PF profile ready.');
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
      <Shell width="read" title={selected.kind === '16pf' ? '16PF profile' : 'Shipboard SJT report'}>
        <PageTitle
          back={{ to: '/test', label: 'Written test' }}
          note={`Completed ${day(selected.createdAt)} · Practice profile only (not an official screening gate).`}
          actions={
            <Button size="sm" variant="secondary" leftIcon={<RotateCcw size={14} />} onClick={() => setMode('hub')}>
              All psychometric tests
            </Button>
          }
        >
          {selected.kind === '16pf' ? '16PF Maritime Profile' : 'Shipboard SJT Report'}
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
          note={`Page ${pfPage + 1} of ${pfTotalPages} · ${pfDone} of ${PF_QUESTIONS.length} answered. Answer honestly — consistency and over-polishing are checked.`}
          actions={<Button size="sm" variant="ghost" onClick={() => setMode('hub')}>Exit</Button>}
        >
          16PF Maritime Profile
        </PageTitle>

        <div className="mt-4">
          <SegmentedBar value={pfDone} max={PF_QUESTIONS.length} segments={12} tone="violet" label="16PF progress" />
        </div>

        <ol className="mt-5 space-y-3">
          {pfSlice.map((q, idx) => {
            const globalNum = pfPage * PF_PAGE_SIZE + idx + 1;
            const val = pfAnswers[q.id];
            return (
              <li key={q.id} className="rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] sm:p-5">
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
                          'flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition-colors',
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
                <div className="mt-1.5 flex justify-between text-[11px] text-calm-faint sm:hidden">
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
            <Button disabled={!pageComplete} rightIcon={<ArrowRight size={15} />} onClick={() => { setPfPage((p) => p + 1); window.scrollTo(0, 0); }}>
              Next 8
            </Button>
          ) : (
            <Button loading={submitAction.busy} disabled={pfDone < PF_QUESTIONS.length} onClick={submit16pf}>
              See my profile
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
      <Shell width="read" title="Shipboard SJT">
        <PageTitle
          note={`Scenario ${sjtIndex + 1} of ${SJT_SCENARIOS.length} · ${sjtDone} answered`}
          actions={<Button size="sm" variant="ghost" onClick={() => setMode('hub')}>Exit</Button>}
        >
          Shipboard SJT
        </PageTitle>

        <div className="mt-4">
          <SegmentedBar value={sjtDone} max={SJT_SCENARIOS.length} segments={12} tone="blue" label="SJT progress" />
        </div>

        <div className="mt-5 rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)] sm:p-7">
          <p className="text-[12.5px] font-medium text-calm">{sc.category}</p>
          <h2 className="mt-1 font-montserrat text-[19px] font-bold text-white">{sc.title}</h2>
          <p className="mt-2 text-[15px] leading-[1.6] text-white/90">{sc.situation}</p>

          <div className="mt-5 space-y-2.5">
            {sc.options.map((opt) => {
              const active = picked === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSjtAnswers((prev) => ({ ...prev, [sc.id]: opt.id }))}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-[12px] border px-4 py-3.5 text-left text-[14.5px] leading-[1.55] transition-colors',
                    active
                      ? 'border-accent bg-[rgb(var(--tint-violet))]/50 text-white'
                      : 'border-border bg-primary/40 text-white/90 hover:border-border-strong hover:bg-primary/70',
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
                Next
              </Button>
            ) : (
              <Button loading={submitAction.busy} disabled={sjtDone < SJT_SCENARIOS.length} onClick={submitSjt}>
                Finish &amp; review
              </Button>
            )}
          </div>
        </div>
      </Shell>
    );
  }

  // Hub Mode — matches Interviews format cards 1:1
  const attempts = home.data?.attempts ?? [];
  return (
    <Shell title="Psychometric prep">
      <PageTitle
        back={{ to: '/test', label: 'Written test' }}
        note="Practice for SIMS/ESM (16PF), Anglo-Eastern, GEIMS, MSC, and Fleet Management sponsorship screening."
      >
        Psychometric prep
      </PageTitle>

      {pending(home) ?? (
        <>
          <div className="settle settle-1 mt-6 grid gap-4 sm:grid-cols-2">
            {/* 16PF Studio Card */}
            <div className="group flex flex-col overflow-hidden rounded-[16px] border border-border bg-surface p-2.5 shadow-[var(--lift)] transition-colors hover:border-border-strong">
              <div className={cn('art-stage relative flex h-[138px] items-center justify-center overflow-hidden rounded-[12px] border after:pointer-events-none after:absolute after:inset-0', STAGE_GLOW.violet)}>
                <span className="absolute left-3 top-3 z-10 inline-flex items-center rounded-full border border-border bg-surface/90 px-2.5 py-0.5 text-[11px] font-medium text-white shadow-sm backdrop-blur-sm">
                  48 statements
                </span>
                <BannerArt kind="psychometric" className="relative z-10 h-[92px] w-[92px] transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-[1.05]" />
              </div>
              <div className="flex flex-1 flex-col px-2 pb-2 pt-3.5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-[17px] font-semibold text-white">16PF Personality Profile</h2>
                  <Pill tone="slate" icon={Clock} className="tnum shrink-0">10 min</Pill>
                </div>
                <p className="mt-1.5 text-[13.5px] leading-[1.5] text-calm">
                  Eight sea-readiness traits with automatic consistency and over-polishing checks, in the style of SIMS and Anglo-Eastern.
                </p>
                <div className="mt-auto flex justify-end pt-4">
                  <Button size="sm" rightIcon={<ArrowRight size={14} aria-hidden />} onClick={start16pf}>Start</Button>
                </div>
              </div>
            </div>

            {/* Shipboard SJT Studio Card */}
            <div className="group flex flex-col overflow-hidden rounded-[16px] border border-border bg-surface p-2.5 shadow-[var(--lift)] transition-colors hover:border-border-strong">
              <div className={cn('art-stage relative flex h-[138px] items-center justify-center overflow-hidden rounded-[12px] border after:pointer-events-none after:absolute after:inset-0', STAGE_GLOW.blue)}>
                <span className="absolute left-3 top-3 z-10 inline-flex items-center rounded-full border border-border bg-surface/90 px-2.5 py-0.5 text-[11px] font-medium text-white shadow-sm backdrop-blur-sm">
                  12 scenarios
                </span>
                <BannerArt kind="sjt" className="relative z-10 h-[92px] w-[92px] transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-[1.05]" />
              </div>
              <div className="flex flex-1 flex-col px-2 pb-2 pt-3.5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-[17px] font-semibold text-white">Shipboard SJT</h2>
                  <Pill tone="slate" icon={Clock} className="tnum shrink-0">12 min</Pill>
                </div>
                <p className="mt-1.5 text-[13.5px] leading-[1.5] text-calm">
                  Bridge, deck, and engine dilemmas testing safety speak-up, MARPOL ethics, and chain of command with officer rationales.
                </p>
                <div className="mt-auto flex justify-end pt-4">
                  <Button size="sm" variant="secondary" rightIcon={<ArrowRight size={14} aria-hidden />} onClick={startSjt}>Start</Button>
                </div>
              </div>
            </div>
          </div>

          <Section title="Past reports">
            {attempts.length ? (
              <ul className="space-y-2">
                {attempts.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => { setSelected(a); setMode('result'); }}
                      className="flex w-full items-center gap-3.5 rounded-[12px] border border-border bg-surface p-4 text-left shadow-[var(--lift)] transition-colors hover:border-border-strong"
                    >
                      <IconTile art={a.kind === '16pf' ? 'psychometric' : 'sjt'} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[14.5px] font-semibold text-white">
                            {a.kind === '16pf' ? '16PF Maritime Profile' : 'Shipboard SJT'}
                          </span>
                          {a.desirabilityFlag && <Pill tone="amber" icon={AlertTriangle}>{a.kind === '16pf' ? 'Check validity' : 'Unsafe choice'}</Pill>}
                        </span>
                        <span className="tnum block text-[12.5px] text-calm">
                          {day(a.createdAt)}
                          {a.consistency !== null ? ` · ${a.consistency}% consistent` : ''}
                        </span>
                      </span>
                      <span className="tnum shrink-0 text-[15px] font-bold text-white">{a.overall}%</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Quiet>Your profiles and scenario reviews will appear here after your first run.</Quiet>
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
      <Stage>
        <div className="flex flex-wrap items-center gap-5">
          <RadialRing
            value={result.overall}
            max={100}
            size={80}
            stroke={7}
            tone={result.overall >= 75 ? 'emerald' : result.overall >= 55 ? 'blue' : 'amber'}
            center={<span className="text-[18px]">{result.overall}%</span>}
            label="Maritime trait alignment"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={result.consistency >= 70 ? 'emerald' : 'amber'} icon={result.consistency >= 70 ? ShieldCheck : ShieldAlert} className="tnum">
                Consistency {result.consistency}%
              </Pill>
              {result.desirabilityFlag && (
                <Pill tone="amber" icon={AlertTriangle}>Over-polished answers</Pill>
              )}
            </div>
            <p className="text-[14px] leading-[1.6] text-calm">{attempt.summary}</p>
          </div>
        </div>
      </Stage>

      <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
        <ul className="divide-y divide-border">
          {result.traits.map((t) => (
            <li key={t.id} className="p-4 sm:px-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-[14.5px] font-semibold text-white">{t.name}</h3>
                <span className="tnum text-[13px] text-calm">
                  STEN <strong className="text-white">{t.sten}/10</strong> · {t.percent}%
                </span>
              </div>
              <div className="mt-2">
                <SegmentedBar
                  value={t.percent}
                  max={100}
                  segments={10}
                  tone={t.band === 'strong' ? 'emerald' : t.band === 'balanced' ? 'blue' : 'amber'}
                  label={t.name}
                />
              </div>
              <p className="mt-2 text-[13px] leading-[1.55] text-calm">{t.tip}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex justify-end">
        <Button variant="secondary" leftIcon={<RotateCcw size={14} />} onClick={onRetake}>Take again</Button>
      </div>
    </div>
  );
}

function SjtReportView({ attempt, result, onRetake }: { attempt: PsychometricAttemptView; result: SjtResult; onRetake: () => void }) {
  return (
    <div className="mt-6 space-y-6">
      <Stage>
        <div className="flex flex-wrap items-center gap-5">
          <RadialRing
            value={result.overall}
            max={100}
            size={80}
            stroke={7}
            tone={result.unsafeCount > 0 ? 'amber' : result.overall >= 75 ? 'emerald' : 'blue'}
            center={<span className="text-[18px]">{result.overall}%</span>}
            label="SJT score"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="tnum text-[13.5px] font-semibold text-white">{result.bestCount} of {result.items.length} best choices</span>
              {result.unsafeCount > 0 ? (
                <Pill tone="rose" icon={ShieldAlert} className="tnum">{result.unsafeCount} unsafe</Pill>
              ) : (
                <Pill tone="emerald" icon={ShieldCheck}>No unsafe choices</Pill>
              )}
            </div>
            <p className="text-[14px] leading-[1.6] text-calm">{attempt.summary}</p>
          </div>
        </div>
      </Stage>

      <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
        <ol className="divide-y divide-border">
          {result.items.map((item, idx) => (
            <li key={item.id} className="p-4 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14.5px] font-semibold text-white">
                  <span className="tnum mr-1.5 text-calm-faint">{idx + 1}.</span>
                  {item.title}
                </span>
                <Pill tone={item.points === 3 ? 'emerald' : item.points === 2 ? 'blue' : item.points === 1 ? 'amber' : 'rose'}>
                  {item.points === 3 ? 'Best' : item.points === 2 ? 'Good' : item.points === 1 ? 'Weak' : 'Unsafe'}
                </Pill>
              </div>
              <p className="mt-1.5 text-[13px] text-calm">
                Your answer: <strong className="uppercase text-white">{item.chosen ?? '—'}</strong> · Best: <strong className="uppercase text-white">{item.best}</strong>
              </p>
              <p className="mt-1.5 text-[13.5px] leading-[1.55] text-calm">{item.feedback}</p>
            </li>
          ))}
        </ol>
      </div>

      <div className="flex justify-end">
        <Button variant="secondary" leftIcon={<RotateCcw size={14} />} onClick={onRetake}>Take again</Button>
      </div>
    </div>
  );
}
