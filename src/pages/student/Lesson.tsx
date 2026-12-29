/** One topic explained, then straight to using it. */
import { useState } from 'react';
import { useParams } from 'react-router';
import { ArrowRight, Check, ExternalLink } from 'lucide-react';
import type { LessonView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { LessonBody } from '../../components/LessonBody';
import { LinkButton, PageTitle, ROUND, Rows, Section, Wrong, pending, sentence } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Button } from '../../components/ui';
import { useStart } from './useStart';

export default function Lesson() {
  const { topicId = '' } = useParams();
  const lesson = useApi<LessonView>(`/learn/lessons/${encodeURIComponent(topicId)}`);
  const d = lesson.data;
  const mark = useAction();
  const go = useStart();
  const [done, setDone] = useState(false);
  const read = done || d?.read;
  return (
    <Shell width="read" title={d ? sentence(d.topic) : 'Lesson'}>
      <PageTitle back={{ to: '/course', label: 'Course' }} note={d && `${ROUND[d.round]}${d.safety ? '. A safety topic: a wrong answer here counts against you more than any other.' : '.'}`}>{d ? sentence(d.topic) : 'Lesson'}</PageTitle>
      {pending(lesson) ?? (
        <>
          <LessonBody lesson={d!} className="settle settle-1 mt-7" />
          {d!.links.length > 0 && (
            <Section title="Watch or read more">
              <Rows>
                {d!.links.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer noopener" className="flex items-center justify-between gap-4 py-3.5 text-[15px] hover:bg-white/[0.03]">{l.label}<ExternalLink size={15} className="shrink-0 text-calm" aria-label="Opens in a new tab" /></a></li>)}
              </Rows>
            </Section>
          )}
          <p className="mt-6 text-[13px] text-calm-faint">{d!.checked ? 'Checked by a teacher.' : 'Written by AI from the marking notes. A teacher has not checked it yet, so ask if something looks wrong.'}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/10 pt-6">
            <LinkButton to={`/practice?topic=${encodeURIComponent(topicId)}`} rightIcon={<ArrowRight size={16} aria-hidden />}>Practise this topic</LinkButton>
            <Button variant="secondary" loading={go.busy} onClick={() => go.start({ kind: 'drill', focusTopic: topicId })}>Do a drill on it</Button>
            {read ? <span className="inline-flex items-center gap-1.5 text-[14px] text-calm"><Check size={16} className="text-success" aria-hidden /> You have read this</span>
              : <Button variant="ghost" loading={mark.busy} onClick={() => void mark.run(async () => { await api.post(`/learn/lessons/${encodeURIComponent(topicId)}/read`); setDone(true); })}>Mark as read</Button>}
          </div>
          <Wrong className="mt-3">{go.problem ?? mark.problem}</Wrong>
        </>
      )}
    </Shell>
  );
}
