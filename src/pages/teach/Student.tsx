/** One student: what they need now, KPIs, round & delivery analytics, interviews, topics, and record. */
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { AlertTriangle, Brain, Calendar, ChevronDown, PenLine, ShieldAlert } from 'lucide-react';
import { CURATED_DRIVES, TRACK_LABELS } from '../../../shared/drives';
import type { ActionResult, StudentDetail } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi, type Answer } from '../../api/useApi';
import { LineChart } from '../../components/charts';
import { LinksOnce, type Links } from '../../components/LinksOnce';
import { logWords } from '../../components/logWords';
import { Shell } from '../../components/Shell';
import { PageTitle, Quiet, READY, ROUND, STANDING, IDEA, STANDING_ORDER, STATUS, Score, Section, Stale, Wrong, ago, day, due, kindOf, missingWords, mobile, moment, pending, plural, sentence, textLink } from '../../components/parts';
import { KpiCard, Pill, ROUND_META, SafetyPill, SegmentedBar, STANDING_META, type Tone } from '../../components/visual';
import { Badge, Button, Input, Menu, Modal, Textarea, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';
import { useSession } from '../../session/SessionContext';
import { BatchSelect, CourseSelect, DeliveryBreakdown, useBatches, useInstituteName } from './shared';

const CONSENT = { needed: 'Not agreed yet', self: 'Agreed, 18 or older', guardian_pending: 'Under 18, guardian’s form not confirmed', guardian_confirmed: 'Under 18, guardian’s form confirmed' };
const READY_TONE: Record<'ready' | 'on_the_way' | 'stuck' | 'early', Tone> = { ready: 'emerald', on_the_way: 'blue', stuck: 'amber', early: 'slate' };

export default function Student() {
  const { id = '' } = useParams();
  const { on } = useInstitute();
  const answer = useApi<StudentDetail>(on(`/teach/students/${id}`));
  const d = answer.data;
  return (
    <Shell width="wide" title={d?.student.name ?? 'Student'}>
      {pending(answer) ?? <Content d={d!} answer={answer} />}
      <Stale problem={d ? answer.problem : null} />
    </Shell>
  );
}

function Content({ d, answer }: { d: StudentDetail; answer: Answer<StudentDetail> }) {
  const { student: s, stats } = d;
  const { on } = useInstitute();
  const { me } = useSession();
  const navigate = useNavigate();
  const institute = useInstituteName();
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const [made, setMade] = useState<Links | null>(null);
  const [editing, setEditing] = useState(false);
  const [older, setOlder] = useState(false);
  const act = (action: string, said?: string) =>
    go.run(async () => {
      const r = await api.post<ActionResult>(on(`/teach/students/${s.id}/${action}`));
      if (r.joinCode || r.resetToken) setMade({ people: [{ ...s, joinCode: r.joinCode, resetToken: r.resetToken }], institute, hours: r.hours });
      else if (said) toast.success(said);
      await answer.reload();
    });
  const sure = async (title: string, body: ReactNode, action: string, run: () => Promise<unknown>, danger = false) => {
    if (await ask({ title, body, action, danger })) await run();
  };
  const name = s.name || s.request?.name || 'No name';
  const joined = s.status !== 'invited' && s.status !== 'requested';
  const back = { to: on('/teach/students'), label: 'Students' };

  if (s.erased) {
    return (
      <>
        <PageTitle back={back} note={s.batchName ?? undefined}>{name}</PageTitle>
        <p className="mt-4 max-w-[60ch] text-[15px] leading-[1.6] text-calm">Their name, what they said, their marks and their reports are erased, and their place is free. If they come back, add them as a new student.</p>
        <Happened d={d} name={name} />
      </>
    );
  }
  if (s.status === 'left') {
    const erase = () => sure(`Erase everything about ${name}?`, 'Their name, answers, marks and reports are deleted for good, and nobody can bring them back. Do this when they or their guardian ask for it.', 'Erase it', () => go.run(async () => {
      await api.delete(on(`/teach/students/${s.id}`));
      toast.success('Everything about them is erased.');
      navigate(back.to, { replace: true });
    }), true);
    return (
      <>
        <PageTitle back={back} actions={<>{(me?.role === 'owner' || me?.platformAdmin) && <Button variant="ghost" className="!text-danger" disabled={go.busy} onClick={() => void erase()}>Erase everything</Button>}<Button loading={go.busy} onClick={() => void act('restore', `${name} is back.`)}>Bring back</Button></>}>{name}</PageTitle>
        <Wrong className="mt-3">{go.problem}</Wrong>
        <p className="mt-4 max-w-[60ch] text-[15px] leading-[1.6] text-calm">Marked as left, so they cannot practise here. Their interviews and topics are kept, and show again when you bring them back.</p>
        {s.notes && <Section title="Your notes"><p className="max-w-[70ch] whitespace-pre-wrap text-[14px] leading-[1.6]">{s.notes}</p></Section>}
        <Details s={s} />
        <Happened d={d} name={name} />
      </>
    );
  }

  const scored = d.interviews.filter((i) => i.percent !== null).reverse();
  const scoreValues = scored.slice(-10).map((i) => i.percent!);
  const shown = older ? d.interviews : d.interviews.slice(0, 8);
  const strongTopics = d.topics.filter((t) => t.standing === 'strong').length;

  return (
    <>
      <PageTitle
        back={back}
        note={[s.batchName ?? 'No batch', s.week && `week ${s.week}`, s.effectiveCourse, s.rollNo && `roll ${s.rollNo}`].filter(Boolean).join(' · ')}
        actions={
          <>
            {s.status !== 'active' && <Badge variant="outline">{STATUS[s.status]}</Badge>}
            {s.status !== 'requested' && <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>}
            <Menu label="More" items={[
              s.status === 'invited' && { label: 'Make a new join link', onSelect: () => void act('invite') },
              joined && { label: 'Make a password link', onSelect: () => void act('reset-password') },
              joined && { label: 'Sign out everywhere', onSelect: () => void act('sign-out', 'Signed out everywhere.') },
              s.consent !== 'needed' && joined && { label: 'Ask for consent again', onSelect: () => void sure('Ask for consent again?', 'They cannot practise until they have agreed again. Use this when their age was entered wrongly.', 'Ask again', () => act('reset-consent')) },
              s.status === 'active' && { label: 'Pause', onSelect: () => void sure(`Pause ${name}?`, 'They are signed out and cannot practise until you resume them. Nothing is deleted.', 'Pause', () => act('pause')) },
              s.status === 'paused' && { label: 'Resume', onSelect: () => void act('resume') },
              (s.status === 'active' || s.status === 'paused' || s.status === 'invited') && { label: 'Mark as left', danger: true, onSelect: () => void sure(`Mark ${name} as left?`, 'They lose access here and free their place. You can bring them back later.', 'Mark as left', () => act('leave'), true) },
            ]} />
          </>
        }
      >
        {name}
      </PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>

      {s.status === 'requested' && s.request && (
        <Now title="Asked to join" action={<><Button loading={go.busy} onClick={() => void act('approve', `${name} can start.`)}>Let them in</Button><Button variant="ghost" disabled={go.busy} onClick={() => void sure(`Turn down ${name}?`, 'Their request is removed, and so is the account they made for it.', 'Turn down', () => act('reject'), true)}>Turn down</Button></>}>
          {[s.request.name, mobile(s.request.phone), s.request.email, s.request.rollNo && `roll ${s.request.rollNo}`].filter(Boolean).join(', ')}. {s.request.listed ? 'This matches someone on your list.' : 'This person was not on your list. Check that you know them.'}
        </Now>
      )}
      {s.consent === 'guardian_pending' && (
        <Now title="Under 18" action={<Button loading={go.busy} onClick={() => void sure('Do you have the signed form?', `Confirm only when you have the form signed by ${s.guardianName ?? 'their guardian'}.`, 'I have it', () => act('confirm-guardian', `${name} can start.`))}>Confirm the form</Button>}>
          {s.guardianName ?? 'Their guardian'}{s.guardianContact && ` (${s.guardianContact})`} has to sign the permission form before {name} can practise.
        </Now>
      )}

      {/* KPI Strip */}
      <div className="settle settle-1 mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Interview average"
          value={stats.average === null ? '—' : `${stats.average}%`}
          badge={stats.ready.change !== null ? `${stats.ready.change > 0 ? '+' : ''}${stats.ready.change} pts` : 'Last 5'}
          tone={stats.average !== null && stats.average >= 65 ? 'emerald' : 'blue'}
          note={stats.last !== null ? `Latest interview ${stats.last}%` : 'No scored interviews yet'}
          spark={scoreValues.length > 1 ? { kind: 'line', values: scoreValues } : undefined}
          progress={stats.average !== null ? { value: stats.average, max: 100, caption: '65% benchmark for ready' } : undefined}
        />
        <KpiCard
          label="Interviews & practice"
          value={stats.sessions}
          badge="Activity"
          tone="violet"
          note={`${stats.practice} practice answers · ${strongTopics} strong topics`}
          progress={{ value: Math.min(10, stats.sessions), max: 10, caption: `${Math.min(10, stats.sessions)} of 10 for readiness` }}
        />
        <KpiCard
          label="Written test"
          value={stats.written.last === null ? '—' : `${stats.written.last}%`}
          badge="IMU-CET"
          tone="cyan"
          note={stats.written.done > 1 ? `Best ${stats.written.best}% across ${stats.written.done} papers` : stats.written.done === 1 ? '1 paper completed' : 'No full papers yet'}
          progress={stats.written.best !== null ? { value: stats.written.best, max: 100, caption: `Best paper ${stats.written.best}%` } : undefined}
        />
        <KpiCard
          label="Readiness"
          value={<span className="text-[20px]">{READY[stats.ready.state].label}</span>}
          badge={ago(stats.lastActiveAt)}
          tone={READY_TONE[stats.ready.state]}
          note={
            stats.safetyFlags > 0
              ? <span className="text-danger">{plural(stats.safetyFlags, 'unsafe answer')} open</span>
              : stats.ready.missing.length > 0
                ? `Missing: ${missingWords(stats.ready.missing)}`
                : 'Meets all practice criteria'
          }
        />
      </div>

      {/* Readiness & Safety Callout */}
      {stats.safetyFlags > 0 && (
        <div className="mt-4 flex items-start gap-3 rounded-[14px] border border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))] px-4 py-3 text-[14px]">
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-[rgb(var(--hue-rose))]" aria-hidden />
          <p className="text-white">
            <strong className="font-semibold">{plural(stats.safetyFlags, 'unsafe answer has', 'unsafe answers have')} not been put right yet.</strong> Open the interviews marked unsafe below to review what was said and leave a comment.
          </p>
        </div>
      )}

      {/* Performance by Round + Delivery Snapshot */}
      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <Section className="mt-0 flex flex-col lg:col-span-6" title="Performance by round" note="Topic mastery across the three interview rounds.">
          <div className="flex flex-1 flex-col justify-between gap-4 rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
            <div className="space-y-4">
              {d.rounds.map((r) => {
                const meta = ROUND_META[r.round];
                return (
                  <div key={r.round} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <div>
                        <span className="text-[14.5px] font-semibold text-white">{ROUND[r.round]}</span>
                        <span className="ml-2 text-[12.5px] text-calm">
                          {r.tried > 0 ? `${r.strong} strong · ${r.weak} weak of ${r.total}` : `${r.total} topics, none tried`}
                        </span>
                      </div>
                      <span className="tnum text-[15px] font-bold text-white">{r.percent === null ? '—' : `${r.percent}%`}</span>
                    </div>
                    <SegmentedBar value={r.percent ?? 0} max={100} segments={10} tone={r.percent !== null && r.percent < 50 ? 'amber' : meta.tone} label={ROUND[r.round]} />
                  </div>
                );
              })}
            </div>
            <p className="border-t border-border pt-3 text-[12.5px] text-calm-faint">
              A topic is marked strong at 75%+ and weak below 50% after three answers.
            </p>
          </div>
        </Section>

        <Section
          className="mt-0 flex flex-col lg:col-span-6"
          title="How they come across"
          note={d.delivery ? `From ${plural(d.delivery.total, 'spoken answer')} over the last 60 days. Never changes marks.` : 'Voice, pace, and wording signals across recent interviews.'}
        >
          <div className="flex-1 rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
            {d.delivery ? (
              <DeliveryBreakdown delivery={d.delivery} showMeters />
            ) : (
              <Quiet>Not enough spoken interview readings yet to summarise delivery habits.</Quiet>
            )}
          </div>
        </Section>
      </div>

      <Notes key={s.notes} id={s.id} notes={s.notes} answer={answer} />

      <Section title="Interviews">
        <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
          {scored.length > 2 && (
            <div className="border-b border-border p-4 sm:p-5">
              <LineChart name="Interview score" max={100} height={170} format={(v) => `${Math.round(v)}%`} points={scored.map((i) => ({ key: i.id, label: day(i.date), value: i.percent!, marked: i.benchmark, note: i.benchmark ? 'progress test' : kindOf(i.kind, i.company) }))} />
            </div>
          )}
          {d.interviews.length ? (
            <>
              <ul className="divide-y divide-border">
                {shown.map((i) => (
                  <li key={i.id}>
                    <Link to={on(`/teach/reports/${i.id}`)} className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-primary/50">
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2 text-[14.5px] font-medium text-white">
                          {kindOf(i.kind, i.company)}
                          {i.benchmark && <Pill tone="violet">Progress test</Pill>}
                          {i.unsafe > 0 && <Pill tone="rose" icon={ShieldAlert}>{i.unsafe} unsafe</Pill>}
                          {i.fairPlay === 'look' && <Pill tone="amber" icon={AlertTriangle}>Fair play</Pill>}
                        </span>
                        <span className="mt-0.5 block text-[13px] text-calm">{day(i.date)} · {plural(i.answered, 'answer')}{i.comments > 0 && ` · ${plural(i.comments, 'comment')}`}</span>
                      </span>
                      <Score of={i} />
                    </Link>
                  </li>
                ))}
              </ul>
              {d.interviews.length > 8 && (
                <div className="border-t border-border px-4 py-2.5">
                  <button type="button" className={textLink} onClick={() => setOlder((v) => !v)}>{older ? 'Show fewer' : `Show all ${d.interviews.length}`}</button>
                </div>
              )}
            </>
          ) : (
            <div className="p-5"><Quiet>None yet.</Quiet></div>
          )}
        </div>
      </Section>

      {d.tests.length > 0 && (
        <Section title="Written tests">
          <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
            <ul className="divide-y divide-border">
              {d.tests.slice(0, 10).map((t) => (
                <li key={t.id}>
                  <Link to={on(`/teach/tests/${t.id}`)} className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-primary/50">
                    <span><span className="block text-[14.5px] font-medium text-white">{t.name}{t.kind === 'test' && ', one subject'}</span><span className="tnum block text-[13px] text-calm">{day(t.date)} · {t.answered} of {t.size} answered</span></span>
                    <span className="tnum shrink-0 text-[15px] font-semibold text-white">{t.percent === null ? '' : `${t.percent}%`}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Section>
      )}

      {d.prep && (d.prep.psychometric.length > 0 || d.prep.essays.length > 0 || d.prep.drives.length > 0) && (
        <Section title="Psychometric, essays & sponsorship drives" note="16PF/SJT runs, 300-word essays, and shipping intakes this student is tracking.">
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)]">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <Brain size={15} className="text-[rgb(var(--hue-violet))]" aria-hidden />
                16PF &amp; SJT ({d.prep.psychometric.length})
              </div>
              {d.prep.psychometric.length > 0 ? (
                <ul className="mt-3 divide-y divide-border">
                  {d.prep.psychometric.slice(0, 5).map((p) => {
                    const flagged = p.desirabilityFlag || (p.consistency !== null && p.consistency < 65);
                    return (
                      <li key={p.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 text-[13px] font-medium text-white">
                            {p.kind === '16pf' ? '16PF Profile' : 'Shipboard SJT'}
                            {flagged && <Pill tone="amber">Flag</Pill>}
                          </span>
                          <span className="block text-[11.5px] text-calm">{day(p.createdAt)}</span>
                        </span>
                        <span className="tnum text-[14px] font-bold text-white">{p.overall}%</span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="mt-2 text-[13px] text-calm-faint">None taken yet.</p>}
            </div>

            <div className="rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)]">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <PenLine size={15} className="text-[rgb(var(--hue-emerald))]" aria-hidden />
                300-word essays ({d.prep.essays.length})
              </div>
              {d.prep.essays.length > 0 ? (
                <ul className="mt-3 divide-y divide-border">
                  {d.prep.essays.slice(0, 5).map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium text-white">{e.promptTitle}</span>
                        <span className="tnum flex items-center gap-1.5 text-[11.5px] text-calm">
                          {e.wordCount}w · {day(e.createdAt)}
                          {e.pasted && <Pill tone="amber">Pasted</Pill>}
                        </span>
                      </span>
                      <span className="tnum text-[14px] font-bold text-white">{e.score}%</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-[13px] text-calm-faint">No essays yet.</p>}
            </div>

            <div className="rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)]">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <Calendar size={15} className="text-[rgb(var(--hue-cyan))]" aria-hidden />
                Tracked drives ({d.prep.drives.length})
              </div>
              {d.prep.drives.length > 0 ? (
                <ul className="mt-3 divide-y divide-border">
                  {d.prep.drives.slice(0, 6).map((dr) => {
                    const label = CURATED_DRIVES.find((c) => c.key === dr.driveKey)?.companyName ?? (dr.driveKey.startsWith('inst:') ? 'Institute drive' : dr.driveKey);
                    return (
                      <li key={dr.driveKey} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                        <span className="truncate text-[13px] font-medium text-white">{label}</span>
                        <Pill tone={dr.status === 'selected' ? 'emerald' : dr.status === 'interview_scheduled' || dr.status === 'test_done' ? 'violet' : dr.status === 'applied' ? 'blue' : 'slate'}>
                          {TRACK_LABELS[dr.status]}
                        </Pill>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="mt-2 text-[13px] text-calm-faint">Not tracking any drives yet.</p>}
            </div>
          </div>
        </Section>
      )}

      {d.mind && (
        <Section title="What NERV has learned" note={`Worked out by an AI from ${plural(d.mind.answers, 'answer')}, last ${ago(d.mind.at).toLowerCase()}. The next interviews go by it. It can be wrong, and it never changes a mark.`}>
          <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
            {d.mind.brief && <p className="max-w-[70ch] text-[14.5px] leading-[1.6] text-white"><span className="font-medium text-calm">Interviewer brief: </span>{d.mind.brief}</p>}
            {d.mind.habits.length > 0 && <p className="mt-2.5 max-w-[70ch] text-[14px] leading-[1.55] text-calm"><span className="font-medium text-white/80">How they answer: </span>{d.mind.habits.map((h) => h.text).join('; ')}.</p>}
            {d.ideas.some((i) => i.state !== 'solid') && (
              <ul className="mt-4 divide-y divide-border border-t border-border">
                {d.ideas.filter((i) => i.state !== 'solid').slice(0, 8).map((i) => (
                  <li key={i.id} className="py-3 text-[14px] leading-[1.5] last:pb-0">
                    <span className="text-[14.5px] font-medium text-white">{sentence(i.name)}</span>{' '}
                    <span className={IDEA[i.state].className}>{IDEA[i.state].label.toLowerCase()}</span>
                    <span className="mt-0.5 block text-calm">{i.note}{i.quote && <> — “{i.quote}”</>}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Section>
      )}

      <Section title="Interview topics" note="A topic needs three answers before it is judged.">
        <div className="space-y-2.5">
          {STANDING_ORDER.map((k) => {
            const topics = d.topics.filter((t) => t.standing === k);
            if (!topics.length) return null;
            const sm = STANDING_META[k];
            return (
              <details key={k} open={k === 'weak'} className="group overflow-hidden rounded-[14px] border border-border bg-surface shadow-[var(--lift)]">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 text-[14.5px] font-semibold hover:bg-primary/40">
                  <span className={STANDING[k].className}>{STANDING[k].label}</span>
                  <span className="flex items-center gap-2">
                    <Pill tone={sm.tone}>{topics.length}</Pill>
                    <ChevronDown size={15} className="text-calm transition-transform group-open:rotate-180" aria-hidden />
                  </span>
                </summary>
                <ul className="divide-y divide-border border-t border-border bg-primary/30 px-4 py-1 text-[14px]">
                  {topics.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-4 py-2">
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="text-white">{sentence(t.name)}</span>
                        {t.safety && <SafetyPill />}
                        <span className="text-[12.5px] text-calm-faint">{ROUND[t.round]}</span>
                      </span>
                      <span className="tnum shrink-0 text-[13px] text-calm">{t.attempts > 0 ? `${plural(t.attempts, 'answer')}${t.lastMark === null ? '' : `, last ${t.lastMark}/4`}` : t.read ? 'Lesson read' : ''}</span>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      </Section>

      {d.assignments.length > 0 && (
        <Section title="Assignments">
          <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
            <ul className="divide-y divide-border">
              {d.assignments.map((a) => {
                const w = due(a.dueOn);
                return (
                  <li key={a.id} className="flex justify-between gap-4 px-4 py-3 text-[14px]">
                    <span className="font-medium text-white">{a.title}</span>
                    <span className={cn('shrink-0', a.doneAt ? 'text-success' : w.late ? 'text-warning' : 'text-calm')}>{a.doneAt ? `Done ${ago(a.doneAt).toLowerCase()}` : w.text}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </Section>
      )}

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <Details s={s} edit={s.status === 'requested' ? undefined : () => setEditing(true)} />

        {joined && (
          <Section className="mt-0" title="Active sign-in" note="Only one device can be signed in at a time.">
            <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
              {d.signedIn.length ? (
                <ul className="divide-y divide-border">
                  {d.signedIn.map((x, i) => (
                    <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                      <span className="block text-[14.5px] font-medium text-white">{x.what}</span>
                      <span className="block text-[13px] text-calm">Last active {ago(x.lastSeenAt).toLowerCase()}</span>
                    </li>
                  ))}
                </ul>
              ) : <Quiet>Not signed in anywhere right now.</Quiet>}
            </div>
          </Section>
        )}
      </div>

      <Happened d={d} name={name} />

      {editing && <Edit d={d} onClose={() => setEditing(false)} onSaved={async () => { setEditing(false); await answer.reload(); }} />}
      <LinksOnce made={made} onClose={() => setMade(null)} />
    </>
  );
}

const Details = ({ s, edit }: { s: StudentDetail['student']; edit?: () => void }) => (
  <Section className="mt-0" title="Details" action={edit && <button type="button" className={textLink} onClick={edit}>Edit</button>}>
    <dl className="divide-y divide-border rounded-[16px] border border-border bg-surface px-4 text-[14px] shadow-[var(--lift)]">
      {([['Mobile', mobile(s.phone)], ['Email', s.email], ['Added', day(s.addedAt)], ['Joined', s.joinedAt ? day(s.joinedAt) : null], ['Consent', s.consentAt ? `${CONSENT[s.consent]}, ${day(s.consentAt)}` : CONSENT[s.consent]], ['Guardian', [s.guardianName, mobile(s.guardianContact)].filter(Boolean).join(', ')]] as const).map(([k, v]) => v && <div key={k} className="flex justify-between gap-6 py-3"><dt className="text-calm">{k}</dt><dd className="break-words text-right text-white">{v}</dd></div>)}
    </dl>
  </Section>
);

const Happened = ({ d, name }: { d: StudentDetail; name: string }) =>
  d.timeline.length > 0 && (
    <Section title="What has happened">
      <ol className="divide-y divide-border rounded-[16px] border border-border bg-surface px-4 py-1 text-[14px] shadow-[var(--lift)]">
        {d.timeline.map((e, i) => (
          <li key={i} className="flex flex-wrap gap-x-3 py-2.5">
            <time className="tnum w-36 shrink-0 text-calm-faint" dateTime={e.at}>{moment(e.at)}</time>
            <span className="min-w-0 flex-1 basis-56 text-white/90">{e.by || 'NERV'} {logWords({ ...e, about: name })}</span>
          </li>
        ))}
      </ol>
    </Section>
  );

const Now = ({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) => (
  <div className="stage settle settle-1 mt-5 rounded-[14px] p-5">
    <h2 className="text-[16px] font-semibold">{title}</h2>
    <p className="mt-1 max-w-[64ch] text-[14px] leading-[1.55] text-calm">{children}</p>
    <div className="mt-4 flex flex-wrap gap-2">{action}</div>
  </div>
);

function Notes({ id, notes, answer }: { id: string; notes: string; answer: Answer<StudentDetail> }) {
  const { on } = useInstitute();
  const [text, setText] = useState(notes);
  const go = useAction();
  const save = () => void go.run(async () => {
    await api.patch(on(`/teach/students/${id}`), { notes: text });
    answer.set((d) => ({ ...d, student: { ...d.student, notes: text.trim() } }));
  });
  return (
    <Section title="Your notes" note="Only staff see these.">
      <div className="rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)]">
        <Textarea aria-label="Notes about this student" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} rows={text ? 3 : 2} className="!min-h-[60px]" placeholder="For example: nervous speaker, father sails with a shipping company" />
        <Wrong>{go.problem}</Wrong>
        {text !== notes && <Button size="sm" className="mt-2.5" loading={go.busy} onClick={save}>Save the notes</Button>}
      </div>
    </Section>
  );
}

function Edit({ d: { student: s }, onClose, onSaved }: { d: StudentDetail; onClose: () => void; onSaved: () => Promise<void> }) {
  const { on } = useInstitute();
  const batches = useBatches();
  const go = useAction();
  const [form, setForm] = useState({ name: s.name || s.request?.name || '', phone: mobile(s.phone), email: s.email ?? '', rollNo: s.rollNo, batchId: s.batchId ?? '', course: s.course ?? '', guardianName: s.guardianName ?? '', guardianContact: mobile(s.guardianContact) });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.patch(on(`/teach/students/${s.id}`), { ...form, batchId: form.batchId || null, course: form.course || null });
      await onSaved();
    });
  };
  return (
    <Modal open onClose={onClose} title={`Edit ${s.name || 'student'}`}>
      <form onSubmit={save} className="space-y-4">
        <Input label="Full name" value={form.name} onChange={set('name')} required minLength={2} maxLength={120} error={err('name')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Mobile number" type="tel" value={form.phone} onChange={set('phone')} maxLength={30} error={err('phone')} />
          <Input label="Email" type="email" value={form.email} onChange={set('email')} maxLength={254} error={err('email')} />
          <Input label="Roll number" value={form.rollNo} onChange={set('rollNo')} maxLength={40} error={err('rollNo')} />
          <BatchSelect label="Batch" none={batches.data?.canEdit === false ? undefined : 'No batch'} batches={batches.data?.batches} value={form.batchId} onChange={set('batchId')} error={err('batchId')} />
          <CourseSelect label="Course" none="The same as the batch" value={form.course} onChange={set('course')} error={err('course')} />
        </div>
        <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
          <Input label="Guardian’s name" value={form.guardianName} onChange={set('guardianName')} maxLength={120} />
          <Input label="Guardian’s number or email" value={form.guardianContact} onChange={set('guardianContact')} maxLength={120} />
        </div>
        <p className="text-[13px] text-calm">A new number or email is also how they sign in from now on.</p>
        {!['name', 'phone', 'email', 'rollNo', 'batchId', 'course'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>Save</Button></div>
      </form>
    </Modal>
  );
}
