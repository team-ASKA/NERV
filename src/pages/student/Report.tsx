import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Printer } from 'lucide-react';
import type { ReportReply, ReportView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { ReportBody } from '../../components/ReportBody';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Section, Stage, Wrong, ago, day, pending, plural } from '../../components/parts';
import { Button, useConfirm, useToast } from '../../components/ui';
import { useStart } from './useStart';

export default function Report() {
  const { id = '' } = useParams();
  const answer = useApi<ReportReply>(`/reports/${id}`);
  const { data, reload } = answer;
  const waiting = data?.status === 'pending';
  const [tries, setTries] = useState(0);
  const again = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const forget = async () => {
    if (!(await ask({ title: 'Remove your voice from this report?', body: 'The written answers and the marks stay. The recordings cannot be brought back.', action: 'Remove them', danger: true }))) return;
    if (await again.run(async () => { await api.delete(`/reports/${id}/sound`); await reload(); })) toast.success('Removed.');
  };

  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => void reload().then(() => setTries((n) => n + 1)), tries < 10 ? 2_500 : 10_000);
    return () => clearTimeout(t);
  }, [waiting, reload, tries]);

  const r = data?.report;
  return (
    <Shell width="read" title="Report">
      <PageTitle back={{ to: '/reports', label: 'Reports' }} actions={r && <Button variant="secondary" size="sm" className="print:hidden" leftIcon={<Printer size={15} aria-hidden />} onClick={() => window.print()}>Print or save</Button>}>Your report</PageTitle>
      {pending(answer) ?? (r ? (
        <ReportBody report={r} soundPath={(s) => `/reports/${id}/sound/${s}`} onForgetSound={() => void forget()}>
          <Again r={r} />
          {r.comments.length > 0 && (
            <Section title="From your teacher">
              {r.comments.map((c) => (
                <blockquote key={c.id} className="mt-3 border-l-2 border-white/60 pl-4">
                  <p className="max-w-[64ch] whitespace-pre-line text-[15px] leading-[1.6]">{c.body}</p>
                  <footer className="mt-1 text-[13px] text-calm">{c.author}, {ago(c.at).toLowerCase()}</footer>
                </blockquote>
              ))}
            </Section>
          )}
        </ReportBody>
      ) : data!.status === 'pending' ? (
        <Stage className="mt-6">
          <div role="status">
            <h2 className="font-montserrat text-[23px] font-bold tracking-[-0.02em]">Your answers are being marked</h2>
            <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">{tries < 16 ? 'It usually takes less than a minute. This page shows the report as soon as it is ready.' : 'It is taking longer than usual. You can leave this page: the report will be under Reports.'}</p>
          </div>
          <div className="mt-6 h-1 w-full overflow-hidden rounded-full bg-white/10"><div className="h-full w-1/3 animate-pulse rounded-full bg-white/70" /></div>
        </Stage>
      ) : (
        <Stage className="mt-6">
          <h2 className="font-montserrat text-[23px] font-bold tracking-[-0.02em]">
            {data!.status === 'failed' ? 'The marking did not finish' : data!.status === 'empty' ? 'There is nothing to mark' : 'This interview is still open'}
          </h2>
          <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">
            {data!.status === 'failed' ? 'Your answers are saved. Ask for them to be marked again.' : data!.status === 'empty' ? 'No question was answered, so it did not use up one of your interviews.' : 'Your report is written when it ends.'}
          </p>
          <div className="mt-6">
            {data!.status === 'failed'
              ? <Button loading={again.busy} onClick={() => void again.run(async () => { await api.post(`/reports/${id}/retry`); setTries(0); await reload(); })}>Mark it again</Button>
              : <LinkButton to={data!.status === 'empty' ? '/dashboard' : `/interviews/${id}`}>{data!.status === 'empty' ? 'Go home' : 'Carry on'}</LinkButton>}
          </div>
          <Wrong className="mt-3">{again.problem}</Wrong>
        </Stage>
      ))}
    </Shell>
  );
}

/** The way from a report to doing it better: the weakest answers once more. */
function Again({ r }: { r: ReportView }) {
  const go = useStart();
  if (r.retakeOf) {
    return (
      <Section title="What changed">
        <p className="max-w-[64ch] text-[15px] leading-[1.6] text-white/90">{changed(r)}</p>
        <LinkButton className="mt-4 print:hidden" size="sm" variant="secondary" to={`/reports/${r.retakeOf}`}>Open the first interview</LinkButton>
      </Section>
    );
  }
  if (!r.weak && !r.retakes.length) return null;
  return (
    <Section
      title={r.weak ? (r.weak === 1 ? 'Try your weakest answer again' : `Try your ${r.weak} weakest answers again`) : 'Second tries'}
      note={r.weak ? 'The same questions, asked again. Afterwards both answers stand side by side. It takes a few minutes and does not use up an interview.' : undefined}
    >
      {r.weak > 0 && <Button className="print:hidden" loading={go.busy} onClick={() => go.start({ retakeOf: r.sessionId })}>Try again</Button>}
      <Wrong className="mt-3">{go.problem}</Wrong>
      {r.retakes.length > 0 && (
        <p className="mt-4 text-[14px] text-calm">{r.retakes.map((x, i) => <span key={x.id}>{i > 0 && ', '}<Link to={`/reports/${x.id}`} className="text-white underline underline-offset-4">Second try, {day(x.date)}</Link>{!x.ready && ' (being marked)'}</span>)}</p>
      )}
    </Section>
  );
}

function changed(r: ReportView): string {
  const both = r.answers.filter((a) => a.mark !== null && a.before && a.before.mark !== null);
  if (!both.length) return 'There is nothing to compare yet.';
  const n = (test: (d: number) => boolean) => both.filter((a) => test(a.mark! - a.before!.mark!)).length;
  const up = n((d) => d > 0);
  const same = n((d) => d === 0);
  const down = n((d) => d < 0);
  const parts = [up && `${plural(up, 'answer')} got better`, same && `${same} stayed the same`, down && `${down} went down`].filter(Boolean);
  return `${parts.join(', ')}. ${up === both.length ? 'That is what practice does.' : up ? 'Go over the others in the lessons first, then try once more.' : 'Read the better answers and the lessons before the next try.'}`;
}
