import { useNavigate } from 'react-router';
import type { SessionKind } from '../../../shared/learning';
import type { InterviewView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction } from '../../api/useApi';
import { useConfirm } from '../../components/ui';

export interface StartWith {
  kind?: SessionKind;
  /** For a company room. Without it the next one they have not been in. */
  company?: string;
  /** Ask the weakest answers of that interview again. */
  retakeOf?: string;
  focusTopic?: string;
  assignmentId?: string;
  /** End the one that is open and begin a new one. */
  replace?: boolean;
}

/** Begins an interview and goes to it. When one is already open, asks what to do with it. */
export function useStart(): { start: (o: StartWith) => void; busy: boolean; problem: string | null } {
  const navigate = useNavigate();
  const ask = useConfirm();
  const go = useAction();
  const start = (o: StartWith) =>
    void go.run(async () => {
      let r = await api.post<{ created: boolean; interview: InterviewView }>('/interviews', o);
      if (!r.created) {
        const fresh = await ask({
          title: 'You have an interview open',
          body: 'Carry on with it, or end it and begin this one. Anything you answered is still marked.',
          action: 'End it and begin', cancel: 'Carry on with it',
        });
        if (fresh) r = await api.post<{ created: boolean; interview: InterviewView }>('/interviews', { ...o, replace: true });
      }
      navigate(`/interviews/${r.interview.id}`);
    });
  return { start, busy: go.busy, problem: go.problem };
}
