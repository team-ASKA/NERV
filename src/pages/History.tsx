/** Paginated full history (server-side, 20/page, max 50). */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { supabaseInterviewService, type InterviewRecord } from '../services/supabaseInterviewService';
import { AppShell } from '../components/AppShell';
import { Button, Card, EmptyState } from '../components/ui';

const ROUND_NAMES: Record<string, string> = { technical: 'Technical', core: 'Core', hr: 'HR' };

function formatWhen(iso?: string): string {
  if (!iso) return 'Interview';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** First real sentence of the written report, with markdown stripped. */
function snippetOf(md?: string): string {
  if (!md) return '';
  const line = md
    .split('\n')
    .map((l) => l.replace(/^[#>*\-\s]+/, '').replace(/[_*`]/g, '').trim())
    .find((l) => l.length > 40 && !/^interview performance report$/i.test(l));
  return line ?? '';
}

export default function History() {
  const [items, setItems] = useState<InterviewRecord[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (c?: string | null) => {
    setLoading(true);
    try {
      const page = await supabaseInterviewService.getHistoryPage(c ?? undefined, 20);
      setItems((prev) => (c ? [...prev, ...page.items] : page.items));
      setCursor(page.nextCursor);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(null);
  }, []);

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-4 px-4 pb-10 pt-6 sm:px-6">
        <p className="eyebrow">Archive</p>
        <h1 className="font-montserrat text-[28px] font-bold tracking-[-0.02em] text-white">History</h1>
        {error && (
          <Card className="p-4">
            <p className="text-sm text-red-300" role="alert">{error}</p>
            <Button className="mt-2" variant="secondary" onClick={() => void load(null)}>Retry</Button>
          </Card>
        )}
        {items.length === 0 && !loading && !error && (
          <EmptyState
            title="No interviews yet"
            description="Each finished session lands here as one ruled row: date, length, and the evidence behind your report."
            action={
              <Link to="/dashboard">
                <Button rightIcon={<ArrowRight className="h-4 w-4" />}>Start a practice interview</Button>
              </Link>
            }
          />
        )}
        {items.length > 0 && (
          <ul className="settle divide-y divide-white/10 rounded-[14px] border border-border bg-surface px-4 sm:px-5">
            {items.map((i) => {
              const row = i as unknown as {
                summary_markdown?: string;
                questions_data?: { totalQuestions?: number; rounds?: Array<{ round?: string }> } | null;
              };
              const rounds = (row.questions_data?.rounds ?? [])
                .map((r) => ROUND_NAMES[r.round ?? ''] ?? r.round)
                .filter(Boolean);
              return (
                <li key={i.id} className="flex items-center justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <p className="text-[15px] font-medium text-white">{formatWhen(i.created_at)}</p>
                    <p className="tnum mt-0.5 text-[14px] text-calm">
                      {rounds.length ? `${rounds.join(', ')}  ·  ` : ''}
                      {i.total_duration_minutes ?? 0} min
                      {row.questions_data?.totalQuestions ? `  ·  ${row.questions_data.totalQuestions} questions` : ''}
                    </p>
                    {snippetOf(row.summary_markdown) && (
                      <p className="mt-1 line-clamp-2 max-w-[60ch] text-[13px] leading-[1.5] text-calm-faint">
                        {snippetOf(row.summary_markdown)}
                      </p>
                    )}
                  </div>
                  <Link
                    to={`/reports/${i.id}`}
                    className="inline-flex shrink-0 items-center gap-1 text-[14px] font-bold text-white hover:text-calm"
                  >
                    View <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {cursor && <Button variant="secondary" onClick={() => void load(cursor)} disabled={loading}>Load more</Button>}
      </div>
    </AppShell>
  );
}
