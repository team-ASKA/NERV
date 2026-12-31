/** A button that opens a short list of actions. */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '../../lib/cn';

/** Pixels between the list and the edge of the screen. */
const EDGE = 8;

export interface MenuItem {
  label: string;
  onSelect: () => void;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}

export function Menu({ items, label, button, header, className, align = 'right' }: { items: Array<MenuItem | null | false | undefined>; label: string; button?: ReactNode; header?: ReactNode; className?: string; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const shown = items.filter((i): i is MenuItem => Boolean(i));

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    root.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  // On a narrow screen the button can be too close to one side for the whole list.
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    const { left, right } = el.getBoundingClientRect();
    const by = Math.max(EDGE - left, Math.min(0, document.documentElement.clientWidth - EDGE - right));
    if (by) el.style.transform = `translateX(${by}px)`;
  }, [open]);

  const key = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    } else if (e.key === 'Tab') setOpen(false);
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const all = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
      const at = all.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
      all[next]?.focus();
    }
  };

  if (!shown.length) return null;
  return (
    <div ref={root} className={cn('relative', className)} onKeyDown={key}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        className={cn('rounded-lg transition-colors', !button && 'inline-flex h-9 w-9 items-center justify-center text-calm hover:bg-white/5 hover:text-white')}
      >
        {button ?? <MoreHorizontal size={18} />}
      </button>
      {open && (
        <div ref={list} id={id} role="menu" aria-label={label} className={cn('absolute z-50 mt-1 min-w-[200px] rounded-[10px] border border-border-strong bg-surface-overlay p-1 shadow-[var(--lift)]', align === 'right' ? 'right-0' : 'left-0')}>
          {header && <div className="mb-1 border-b border-border px-3 py-2">{header}</div>}
          {shown.map((i) => (
            <button
              key={i.label}
              type="button"
              role="menuitem"
              disabled={i.disabled}
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
                i.onSelect();
              }}
              className={cn('flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-left text-[14px] hover:bg-white/[0.07] disabled:opacity-40', i.danger ? 'text-danger' : 'text-white')}
            >
              {i.icon}
              {i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
