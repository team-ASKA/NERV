import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';

type Size = 'sm' | 'md' | 'lg' | 'xl';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: Size;
  closeOnBackdrop?: boolean;
}

const sizes: Record<Size, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Every dialog that is open, the one on top last. Only that one listens to the keyboard. */
const openNow: object[] = [];

export function Modal({ open, onClose, title, description, children, footer, size = 'md', closeOnBackdrop = true }: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // Callers pass a new function on every render. The effect must not run again
  // for that, or the cursor would jump out of the field being typed in.
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const me = {};
    openNow.push(me);
    const before = document.activeElement;
    const onKey = (e: KeyboardEvent) => {
      if (openNow[openNow.length - 1] !== me) return;
      if (e.key === 'Escape') return close.current();
      if (e.key !== 'Tab' || !panel.current) return;
      const inside = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = inside[0];
      const last = inside[inside.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => {
      if (panel.current?.contains(document.activeElement)) return;
      (body.current?.querySelector<HTMLElement>('input, textarea, select') ?? panel.current)?.focus();
    }, 0);
    return () => {
      window.removeEventListener('keydown', onKey);
      openNow.splice(openNow.indexOf(me), 1);
      // The page behind can be scrolled again when the last one has gone, whichever that is.
      if (!openNow.length) document.body.style.overflow = '';
      window.clearTimeout(t);
      if (before instanceof HTMLElement) before.focus();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-3 sm:items-center sm:p-4">
      <div className="absolute inset-0 animate-fade-in bg-[#0B0820]/70" onClick={closeOnBackdrop ? onClose : undefined} />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descId : undefined}
        className={cn('settle relative flex max-h-[calc(100dvh-1.5rem)] w-full flex-col rounded-[14px] border border-border-strong bg-surface-overlay outline-none', sizes[size])}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <div className="min-w-0">
            {title && <h2 id={titleId} className="text-[18px] font-semibold leading-snug text-white">{title}</h2>}
            {description && <p id={descId} className="mt-1.5 text-[14px] leading-[1.5] text-calm">{description}</p>}
          </div>
          <button onClick={onClose} type="button" className="-mr-1.5 -mt-1 rounded-lg p-1.5 text-calm transition-colors hover:bg-white/5 hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div ref={body} className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
