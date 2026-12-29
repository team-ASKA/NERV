/** One topic of the written test: the note, what to know by heart, and ten questions. */
import { useParams } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { SUBJECT_NAME } from '../../../shared/cet/papers';
import type { CetTopicView } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { PageTitle, STANDING, Section, Stage, Wrong, pending } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useBegin } from './useBegin';

export default function TestTopic() {
  const { id = '' } = useParams();
  const view = useApi<CetTopicView>(`/cet/topics/${encodeURIComponent(id)}`);
  const { begin, busy, problem } = useBegin();
  const t = view.data?.topic;
  return (
    <Shell width="read" title={t?.name ?? 'Written test'}>
      <PageTitle back={{ to: '/test', label: 'Written test' }} note={t && <>{SUBJECT_NAME[t.subject]}{t.week && `, week ${t.week}`}. <span className={STANDING[t.standing].className}>{STANDING[t.standing].label}</span>{t.right + t.wrong > 0 && <span className="tnum">, {t.right} of {t.right + t.wrong} right the last time you met them</span>}</>}>{t?.name ?? 'Topic'}</PageTitle>
      {pending(view) ?? (
        <>
          <Stage className="mt-6">
            <p className="max-w-[60ch] text-[17px] leading-[1.6]">{t!.note}</p>
            <Button className="mt-6" size="lg" loading={busy} disabled={!t!.questions} rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => begin({ what: `topic:${t!.id}` })}>Answer ten questions</Button>
            <p className={cn('mt-3 text-[13px]', t!.questions ? 'text-calm' : 'text-warning')}>{t!.questions ? 'No clock. The solution comes after each answer.' : 'The questions on this topic are still being checked.'}</p>
            <Wrong className="mt-2">{problem}</Wrong>
          </Stage>
          <Section title="Know by heart" note="Write these on paper from memory before you begin, then compare.">
            <ul className="divide-y divide-white/10 border-y border-white/10">
              {t!.facts.map((f) => <li key={f} className="py-3 text-[15px] leading-[1.55]">{f}</li>)}
            </ul>
          </Section>
        </>
      )}
    </Shell>
  );
}
