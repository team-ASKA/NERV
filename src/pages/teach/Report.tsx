/** A student's report with the tools to correct and comment on it. */
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Printer } from 'lucide-react';
import type { TeachReport } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { ReportBody } from '../../components/ReportBody';
import { Shell } from '../../components/Shell';
import { PageTitle, Problem, Quiet, ROUND, Section, Wrong, ago, day, pending } from '../../components/parts';
import { Button, Textarea, useConfirm } from '../../components/ui';
import { useInstitute } from '../../lib/institute';
import { useSession } from '../../session/SessionContext';

export default function Report() {
  const { id = '' } = useParams();
  const { on } = useInstitute();
  const { me } = useSession();
  const answer = useApi<TeachReport>(on(`/teach/reports/${id}`));
  const d = answer.data;
  const r = d?.report;
  const [text, setText] = useState('');
  const go = useAction();
  const ask = useConfirm();
  const comment = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post(on(`/teach/reports/${id}/comments`), { body: text });
      setText('');
      await answer.reload();
    });
  };
  const remove = async (commentId: string) => {
    if (!(await ask({ title: 'Remove this comment?', action: 'Remove', danger: true }))) return;
    void go.run(async () => {
      await api.delete(on(`/teach/comments/${commentId}`));
      await answer.reload();
    });
  };
  return (
    <Shell width="read" title={d ? `${d.student.name}, report` : 'Report'}>
      <PageTitle back={d ? { to: on(`/teach/students/${d.student.id}`), label: d.student.name } : { to: on('/teach/students'), label: 'Students' }} actions={r && <Button variant="secondary" size="sm" leftIcon={<Printer size={15} aria-hidden />} onClick={() => window.print()}>Print or save</Button>}>
        {d ? d.student.name : 'Report'}
      </PageTitle>
      {pending(answer) ?? (r ? (
        <ReportBody
          report={r}
          soundPath={(s) => on(`/teach/reports/${id}/sound/${s}`)}
          onCorrect={async (markId, c) => { await api.patch(on(`/teach/marks/${markId}`), c); await answer.reload(); }}
          onLooked={async () => { await api.post(on(`/teach/reports/${id}/fair-play`)); await answer.reload(); }}
          onRestore={async (markId) => { await api.patch(on(`/teach/marks/${markId}`), { restore: true }); await answer.reload(); }}
        >
          {(r.retakeOf || r.retakes.length > 0) && (
            <p className="mt-5 text-[14px] text-calm">
              {r.retakeOf ? <>A second try at the weakest answers of <Link to={on(`/teach/reports/${r.retakeOf}`)} className="text-white underline underline-offset-4">an earlier interview</Link>. It counts for no average.</>
                : <>Tried again: {r.retakes.map((x, i) => <span key={x.id}>{i > 0 && ', '}<Link to={on(`/teach/reports/${x.id}`)} className="text-white underline underline-offset-4">second try, {day(x.date)}</Link></span>)}</>}
            </p>
          )}
          <Section title="Comments" note="The student sees these at the top of the report.">
            {r.comments.map((c) => (
              <blockquote key={c.id} className="mb-4 border-l-2 border-white/60 pl-4">
                <p className="max-w-[64ch] whitespace-pre-line text-[15px] leading-[1.6]">{c.body}</p>
                <footer className="mt-1 text-[13px] text-calm">{c.author}, {ago(c.at).toLowerCase()}{(c.authorId === me?.id || me?.role === 'owner' || me?.platformAdmin) && <> <button type="button" onClick={() => void remove(c.id)} className="ml-2 rounded underline underline-offset-4 hover:text-white print:hidden">Remove</button></>}</footer>
              </blockquote>
            ))}
            <form onSubmit={comment} className="print:hidden">
              <Textarea aria-label="Write a comment" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} className="!min-h-[64px]" placeholder="One thing they did well, one thing to do before the next interview" />
              <Wrong>{go.problem}</Wrong>
              {text.trim() && <Button type="submit" size="sm" className="mt-2" loading={go.busy}>Post the comment</Button>}
            </form>
          </Section>
        </ReportBody>
      ) : d!.status === 'failed' ? (
        <>
          <Problem message="The marking did not finish. The answers are saved." onRetry={() => void go.run(async () => { await api.post(on(`/teach/reports/${id}/retry`)); await answer.reload(); })} />
          <Wrong className="mt-3">{go.problem}</Wrong>
        </>
      ) : <div className="mt-6"><Quiet>This interview is being marked, or is not finished yet.</Quiet><Button className="mt-4" variant="secondary" loading={answer.loading} onClick={() => void answer.reload()}>Check again</Button></div>)}

      {d && d.transcript.length > 0 && (
        <Section title="Everything that was said">
          <details>
            <summary className="w-fit cursor-pointer list-none rounded text-[14px] font-semibold underline-offset-4 hover:underline">Open the transcript</summary>
            <div className="mt-4 space-y-3 text-[15px] leading-[1.6]">
              {d.transcript.map((t, i) => (
                <div key={i}>
                  {(i === 0 || d.transcript[i - 1]!.round !== t.round) && <h3 className="mb-3 mt-6 text-[14px] font-semibold text-calm">{ROUND[t.round]}</h3>}
                  <p className={t.role === 'interviewer' ? 'max-w-[66ch] text-white' : 'max-w-[66ch] border-l-2 border-white/20 pl-4 text-white/75'}>{t.text}</p>
                </div>
              ))}
            </div>
          </details>
        </Section>
      )}
    </Shell>
  );
}
