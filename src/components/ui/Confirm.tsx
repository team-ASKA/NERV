/** "Are you sure?" as a question that can be awaited. */
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

export interface Question {
  title: string;
  body?: ReactNode;
  action: string;
  cancel?: string;
  danger?: boolean;
}

const Context = createContext<((q: Question) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);
  const answer = useRef<(yes: boolean) => void>(() => undefined);
  const ask = useCallback((q: Question) => {
    setAsked(q);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
    });
  }, []);
  const done = (yes: boolean) => {
    setOpen(false);
    answer.current(yes);
  };
  return (
    <Context.Provider value={ask}>
      {children}
      <Modal
        open={open}
        onClose={() => done(false)}
        title={asked?.title}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => done(false)}>{asked?.cancel ?? 'Cancel'}</Button>
            <Button variant={asked?.danger ? 'danger' : 'primary'} onClick={() => done(true)}>{asked?.action}</Button>
          </>
        }
      >
        {asked?.body && <div className="text-[14px] leading-[1.55] text-calm">{asked.body}</div>}
      </Modal>
    </Context.Provider>
  );
}

export function useConfirm(): (q: Question) => Promise<boolean> {
  const ask = useContext(Context);
  if (!ask) throw new Error('useConfirm outside ConfirmProvider');
  return ask;
}
