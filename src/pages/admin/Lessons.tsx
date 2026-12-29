/** One lesson for each topic: read it, change it, approve it. */
import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import type { LessonContent } from '../../../shared/lessons';
import type { LessonDetail, LessonLine } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { LessonBody } from '../../components/LessonBody';
import { Shell } from '../../components/Shell';
import { PageTitle, ROUND, Rows, Section, Stale, Wrong, ago, moment, pending, plural, sentence } from '../../components/parts';
import { Badge, Button, Input, Textarea, useConfirm, useToast } from '../../components/ui';

const STATE = { missing: { label: 'Not written', variant: 'outline' }, draft: { label: 'To check', variant: 'warning' }, approved: { label: 'Approved', variant: 'success' }, rejected: { label: 'Rejected', variant: 'outline' } } as const;

export default function Lessons() {
  const [params] = useSearchParams();
  const topic = params.get('topic');
  return topic ? <Editor key={topic} topicId={topic} /> : <List />;
}

function List() {
  const list = useApi<{ lessons: LessonLine[] }>('/admin/lessons');
  const [, setParams] = useSearchParams();
  const go = useAction();
  const toast = useToast();
  const lessons = list.data?.lessons ?? [];
  const missing = lessons.filter((l) => l.status === 'missing' && l.approvedQuestions > 0).length;
  const draftAll = () => go.run(async () => {
    const r = await api.post<{ queued: number }>('/admin/lessons/draft-all');
    toast.success(`Writing ${plural(r.queued, 'lesson')}. They appear here over the next few minutes.`);
  });
  return (
    <Shell width="wide" title="Lessons">
      <PageTitle note="Students can read a draft, and it says that nobody has checked it. An approved lesson does not." actions={missing > 0 && <Button variant="secondary" loading={go.busy} onClick={() => void draftAll()}>Have the AI draft {missing}</Button>}>Lessons</PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>
      {pending(list) ?? (['technical', 'core', 'hr'] as const).map((r) => (
        <Section key={r} title={ROUND[r]}>
          <Rows>
            {lessons.filter((l) => l.round === r).map((l) => (
              <li key={l.topicId}>
                <button type="button" onClick={() => { setParams({ topic: l.topicId }); window.scrollTo(0, 0); }} className="flex w-full items-center justify-between gap-4 rounded py-3.5 text-left hover:bg-white/[0.03]">
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium">{sentence(l.topic)}</span>
                    <span className="block text-[13px] text-calm-faint">{[l.source === 'ai' ? 'drafted by AI' : l.source === 'person' ? 'written by hand' : null, l.updatedAt && `changed ${ago(l.updatedAt).toLowerCase()}`, l.reviewer && `approved by ${l.reviewer}`, l.safety && 'safety topic', plural(l.approvedQuestions, 'approved question')].filter(Boolean).map((s, i) => (i ? s : sentence(String(s)))).join(', ')}</span>
                  </span>
                  <Badge variant={STATE[l.status].variant}>{STATE[l.status].label}</Badge>
                </button>
              </li>
            ))}
          </Rows>
        </Section>
      ))}
      <Stale problem={list.data ? list.problem : null} />
    </Shell>
  );
}

interface Form {
  idea: string;
  /** One on each line. */
  points: string;
  example: string;
  trap: string;
  body: string;
  links: LessonContent['links'];
}
const toForm = (l: LessonDetail['lesson']): Form => ({ idea: l?.idea ?? '', points: l?.points.join('\n') ?? '', example: l?.example ?? '', trap: l?.trap ?? '', body: l?.body ?? '', links: l?.links ?? [] });
const pointsOf = (f: Form) => f.points.split('\n').map((p) => p.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);

function Editor({ topicId }: { topicId: string }) {
  const answer = useApi<LessonDetail>(`/admin/lessons/${topicId}`);
  const d = answer.data;
  const [form, setForm] = useState<Form | null>(null);
  /** What the server has, as it was written here. */
  const [saved, setSaved] = useState<Form | null>(null);
  const [version, setVersion] = useState(0);
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  // Filled once from what was loaded; later reloads must not wipe what is being written.
  useEffect(() => {
    if (!d || form) return;
    const now = toForm(d.lesson);
    setForm(now);
    setSaved(now);
    setVersion(d.lesson?.version ?? 0);
  }, [d, form]);
  const dirty = Boolean(form) && JSON.stringify(form) !== JSON.stringify(saved);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const set = (k: Exclude<keyof Form, 'links'>) => (e: { target: { value: string } }) => setForm((f) => ({ ...f!, [k]: e.target.value }));
  const setLink = (i: number, k: 'label' | 'url', v: string) => setForm((f) => ({ ...f!, links: f!.links.map((l, n) => (n === i ? { ...l, [k]: v } : l)) }));
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (approve: boolean) => void go.run(async () => {
    const sent = form!;
    const r = await api.put<{ version: number }>(`/admin/lessons/${topicId}`, { version, content: { ...sent, points: pointsOf(sent), links: sent.links.filter((l) => l.url.trim()) }, approve });
    setVersion(r.version);
    setSaved(sent);
    await answer.reload();
    toast.success(approve ? 'Saved and approved.' : 'Saved as a draft.');
  });
  const rewrite = async () => {
    if (!(await ask({ title: 'Have the AI write it again?', body: 'It writes a new draft from the approved marking points. What is here now stays in the earlier versions.', action: 'Write it again' }))) return;
    await go.run(async () => {
      await api.post(`/admin/lessons/${topicId}/rewrite`);
      await answer.reload();
      // Filled again from what has just been loaded, so not before.
      setForm(null);
    });
  };
  const back = { to: '/admin/lessons', label: 'All lessons' };
  return (
    <Shell width="wide" title={d ? sentence(d.topic) : 'Lesson'}>
      <PageTitle
        back={back}
        note={d && (d.lesson ? `${d.lesson.source === 'ai' ? 'Drafted by AI' : 'Written by hand'}, version ${d.lesson.version}, changed ${ago(d.lesson.updatedAt).toLowerCase()}.${d.safety ? ' A safety topic: have someone who has been to sea read it.' : ''}` : 'Nobody has written this one yet. Write it here, or have the AI draft it from the approved questions.')}
        actions={d && <Button variant="secondary" loading={go.busy} onClick={() => void rewrite()}>{d.lesson ? 'Have the AI write it again' : 'Have the AI draft it'}</Button>}
      >
        {d ? sentence(d.topic) : 'Lesson'}
      </PageTitle>
      {pending(answer) ?? (form && (
        <div className="mt-8 grid gap-10 lg:grid-cols-2">
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); save(true); }} className="space-y-5">
            <Textarea label="The main idea" hint="Two or three sentences a Class 12 student follows at once." value={form.idea} onChange={set('idea')} rows={4} maxLength={1200} required error={err('idea')} />
            <Textarea label="What to remember" hint="One on each line, two to eight of them." value={form.points} onChange={set('points')} rows={6} required />
            <Textarea label="How to say it in an interview" value={form.example} onChange={set('example')} rows={4} maxLength={1200} />
            <Textarea label="What people get wrong" value={form.trap} onChange={set('trap')} rows={3} maxLength={800} />
            <Textarea label="More about it" hint="Longer notes, stories from ships, anything you teach in class. An empty line starts a new paragraph." value={form.body} onChange={set('body')} rows={8} maxLength={12000} />
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-white/90">Links to videos or documents</legend>
              <div className="space-y-2">
                {form.links.map((l, i) => (
                  <div key={i} className="flex gap-2">
                    <Input aria-label="Name of the link" placeholder="Name" value={l.label} onChange={(e) => setLink(i, 'label', e.target.value)} maxLength={120} />
                    <Input aria-label="Address of the link" placeholder="https://" value={l.url} onChange={(e) => setLink(i, 'url', e.target.value)} maxLength={500} inputMode="url" />
                    <Button size="icon" variant="ghost" aria-label="Remove this link" onClick={() => setForm({ ...form, links: form.links.filter((_, n) => n !== i) })}><Trash2 size={16} /></Button>
                  </div>
                ))}
                {form.links.length < 6 && <Button size="sm" variant="ghost" leftIcon={<Plus size={14} aria-hidden />} onClick={() => setForm({ ...form, links: [...form.links, { label: '', url: '' }] })}>Add a link</Button>}
              </div>
              <Wrong className="mt-1">{err('links')}</Wrong>
            </fieldset>
            {!['idea', 'links'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
            <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-white/10 bg-primary py-4">
              <Button type="submit" loading={go.busy}>Save and approve</Button>
              <Button variant="secondary" disabled={go.busy || !dirty} onClick={() => save(false)}>Save as a draft</Button>
              {dirty && <span className="text-[13px] text-calm">Not saved yet</span>}
            </div>
          </form>
          <div className="lg:border-l lg:border-white/10 lg:pl-10">
            <h2 className="mb-5 text-[13px] text-calm">What the student sees</h2>
            <LessonBody lesson={{ idea: form.idea || 'The main idea goes here.', points: pointsOf(form), example: form.example, trap: form.trap, body: form.body }} />
            {(d!.versions.length ?? 0) > 0 && (
              <details className="mt-10 border-t border-white/10 pt-4">
                <summary className="cursor-pointer text-[14px] text-calm hover:text-white">Earlier versions ({d!.versions.length})</summary>
                <ul className="mt-2 divide-y divide-white/10">
                  {d!.versions.map((v) => (
                    <li key={v.version} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                      <span className="text-calm">Version {v.version}, {moment(v.at)}{v.by && `, ${v.by}`}</span>
                      <Button size="sm" variant="ghost" onClick={() => { const c = v.data as Partial<LessonContent>; setForm({ idea: c.idea ?? '', points: (c.points ?? []).join('\n'), example: c.example ?? '', trap: c.trap ?? '', body: c.body ?? '', links: c.links ?? [] }); }}>Use this one</Button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>
      ))}
    </Shell>
  );
}
