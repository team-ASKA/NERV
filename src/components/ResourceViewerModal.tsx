/**
 * In-app watermarked PDF & Notes viewer with download-lock enforcement.
 * Uses same-origin iframe rendering + diagonal translucent student watermark (pure Tailwind, CSP-clean).
 */
import { useEffect, useState } from 'react';
import { Check, Download, ExternalLink, FileText, Lock, ShieldCheck, X } from 'lucide-react';
import type { ResourceItem } from '../../shared/views';
import { cn } from '../lib/cn';
import { useSession } from '../session/SessionContext';
import { Button, useToast } from './ui';
import { Pill } from './visual';

const WATERMARK_TILES = Array.from({ length: 12 }, (_, i) => i);

export function ResourceViewerModal({
  resource,
  fileUrl,
  onClose,
  onToggleComplete,
  busyComplete,
}: {
  resource: ResourceItem | null;
  fileUrl: string | null;
  onClose: () => void;
  onToggleComplete?: (resource: ResourceItem) => void;
  busyComplete?: boolean;
}) {
  const { me } = useSession();
  const toast = useToast();
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loadingText, setLoadingText] = useState(false);

  const isTextLike = Boolean(
    resource?.mimeType && (resource.mimeType.startsWith('text/') || resource.mimeType === 'application/json'),
  );
  const isPdf = Boolean(resource?.mimeType === 'application/pdf' || resource?.fileName?.toLowerCase().endsWith('.pdf'));

  useEffect(() => {
    if (!resource || !fileUrl || !isTextLike) {
      setTextContent(null);
      return;
    }
    let alive = true;
    setLoadingText(true);
    fetch(fileUrl, { credentials: 'include' })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error('Could not load file'))))
      .then((txt) => {
        if (alive) setTextContent(txt);
      })
      .catch(() => {
        if (alive) setTextContent('Unable to preview this text file inline.');
      })
      .finally(() => {
        if (alive) setLoadingText(false);
      });
    return () => {
      alive = false;
    };
  }, [resource, fileUrl, isTextLike]);

  useEffect(() => {
    if (!resource) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (resource.downloadLocked && (e.ctrlKey || e.metaKey) && ['s', 'p'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        toast.info('This protected document is view-only inside NERV.');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [resource, onClose, toast]);

  if (!resource) return null;

  const watermarkLabel = [
    me?.name || me?.email || 'NERV Student',
    me?.institute?.name || 'NERV Maritime',
    new Date().toISOString().slice(0, 10),
  ].join(' · ');

  const iframeSrc = fileUrl ? `${fileUrl}${resource.downloadLocked ? '#toolbar=0&navpanes=0&scrollbar=1' : ''}` : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={resource.title}
      onContextMenu={(e) => {
        if (resource.downloadLocked) {
          e.preventDefault();
          toast.info('Downloads and right-click save are locked for this study copy.');
        }
      }}
    >
      <div className="flex h-[92dvh] w-full max-w-[1120px] flex-col overflow-hidden rounded-[18px] border border-border-strong bg-surface shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-primary/90 px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <FileText size={16} className="shrink-0 text-accent" aria-hidden />
              <h2 className="truncate font-montserrat text-[15px] font-bold text-white sm:text-[16px]">{resource.title}</h2>
              {resource.chapter && <Pill tone="slate">{resource.chapter}</Pill>}
              {resource.downloadLocked && (
                <Pill tone="amber" icon={Lock}>Protected copy</Pill>
              )}
            </div>
            {resource.description && (
              <p className="mt-0.5 truncate text-[12px] text-calm">{resource.description}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onToggleComplete && (
              <Button
                size="sm"
                variant={resource.completed ? 'primary' : 'secondary'}
                loading={busyComplete}
                leftIcon={<Check size={14} />}
                onClick={() => onToggleComplete(resource)}
              >
                {resource.completed ? 'Completed' : resource.kind === 'dpp' ? 'Mark DPP solved' : 'Mark as read'}
              </Button>
            )}
            {!resource.downloadLocked && fileUrl && (
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-primary"
              >
                <Download size={14} aria-hidden />
                Download
              </a>
            )}
            {resource.url && (
              <a
                href={resource.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-primary"
              >
                <ExternalLink size={14} aria-hidden />
                External link
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document viewer"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-calm hover:text-white"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Viewer Surface + Diagonal Watermark Overlay */}
        <div className={cn('relative flex-1 overflow-hidden bg-primary', resource.downloadLocked && 'select-none')}>
          {iframeSrc && isPdf ? (
            <iframe
              src={iframeSrc}
              title={resource.title}
              className="h-full w-full border-0 bg-white"
            />
          ) : isTextLike ? (
            <div className="h-full overflow-y-auto p-5 sm:p-8">
              {loadingText ? (
                <p className="text-[13.5px] text-calm">Loading document...</p>
              ) : (
                <pre className="mx-auto max-w-[76ch] whitespace-pre-wrap font-sans text-[14.5px] leading-[1.7] text-white/90">
                  {textContent}
                </pre>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
              <FileText size={38} className="text-calm-faint" aria-hidden />
              <p className="mt-3 text-[15px] font-semibold text-white">{resource.fileName || resource.title}</p>
              <p className="mt-1 max-w-[44ch] text-[13px] text-calm">
                Inline preview supports PDF and text/notes documents.
                {!resource.downloadLocked && fileUrl ? ' Use Download above to open this file on your device.' : ''}
              </p>
            </div>
          )}

          {/* Watermark overlay — crisp, translucent, non-blocking */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 z-20 grid select-none grid-cols-2 place-items-center gap-6 overflow-hidden p-6 sm:grid-cols-3"
          >
            {WATERMARK_TILES.map((n) => (
              <div
                key={n}
                className="-rotate-12 whitespace-nowrap font-montserrat text-[11px] font-bold tracking-[0.08em] text-black/[0.11] dark:text-white/[0.09] sm:text-[13px]"
              >
                {watermarkLabel}
              </div>
            ))}
          </div>
        </div>

        {/* Footer Security Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-primary/90 px-4 py-2 text-[11.5px] text-calm sm:px-5">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={13} className="text-[rgb(var(--hue-emerald))]" aria-hidden />
            Watermarked for <strong className="font-semibold text-white">{me?.name || me?.email || 'you'}</strong>
            {resource.downloadLocked ? ' · View-only institute material' : ''}
          </span>
          <span className="tnum text-calm-faint">Press Esc to close</span>
        </div>
      </div>
    </div>
  );
}
