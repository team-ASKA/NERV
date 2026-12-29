import { useNavigate } from 'react-router';
import { api } from '../../api/client';
import { useAction } from '../../api/useApi';
import { useConfirm } from '../../components/ui';

/** Begins a written test, or practice, and goes to it. A clock is only started after asking. */
export function useBegin(): { begin: (o: { what: string; practice?: boolean; clock?: { name: string; questions: number; minutes: number; wrong: number } }) => void; busy: boolean; problem: string | null } {
  const navigate = useNavigate();
  const ask = useConfirm();
  const go = useAction();
  return {
    busy: go.busy,
    problem: go.problem,
    begin: ({ what, practice, clock: c }) =>
      void go.run(async () => {
        if (c && !(await ask({
          title: `Start ${c.name}?`,
          body: `${c.questions} questions in ${c.minutes} minutes${c.wrong ? `, and ${c.wrong} off for a wrong answer` : ', with nothing off for a wrong answer'}. The clock starts now and keeps running when you close the page. Have paper and a pen beside you, and no calculator.`,
          action: 'Start the clock', cancel: 'Not now',
        }))) return;
        const { id } = await api.post<{ id: string }>('/cet/attempts', { what, ...(practice ? { practice } : {}) });
        navigate(`/test/${id}`);
      }),
  };
}
