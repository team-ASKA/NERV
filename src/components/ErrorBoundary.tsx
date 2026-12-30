import { Component, type ErrorInfo, type ReactNode } from 'react';
import { notFetched } from '../lib/page';

/** After this long, loading the page again is worth another try. */
const AGAIN_MS = 60_000;
const button = 'h-10 rounded-lg px-4 text-sm font-medium';

/**
 * The last safety net: a page that broke says so and offers a way on, instead
 * of going blank. Answers live on the server, so nothing said is lost.
 */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { broken: 'page' | 'network' | null }> {
  state = { broken: null };

  static getDerivedStateFromError(error: Error): { broken: 'page' | 'network' } {
    return { broken: notFetched(error) ? 'network' : 'page' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (!notFetched(error)) return console.error('The page broke:', error, info.componentStack);
    if (!navigator.onLine) return window.addEventListener('online', () => location.reload(), { once: true });
    // After an update the old page asks for files that no longer exist. Loading it again is the cure.
    const last = Number(sessionStorage.getItem('nerv-reloaded') ?? 0);
    if (Date.now() - last < AGAIN_MS) return;
    sessionStorage.setItem('nerv-reloaded', String(Date.now()));
    location.reload();
  }

  render(): ReactNode {
    const { broken } = this.state;
    if (!broken) return this.props.children;
    const network = broken === 'network';
    return (
      <main className="flex min-h-dvh items-center justify-center bg-primary px-4">
        <div className="stage w-full max-w-[440px] rounded-[14px] p-6 sm:p-8" role="alert">
          <h1 className="font-montserrat text-[24px] font-bold tracking-[-0.02em]">{network ? 'This page did not arrive' : 'Something broke on this page'}</h1>
          <p className="mt-3 text-[15px] leading-[1.6] text-calm">
            {network ? 'Check your internet, then load it again. Answers you have given are saved.' : 'Load it again. Answers you have given are saved. If it keeps happening, tell your teacher what you were doing.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={() => location.reload()} className={`${button} bg-accent text-accent-on hover:bg-accent-hover`}>Load it again</button>
            {!network && <button type="button" onClick={() => location.assign('/')} className={`${button} border border-border-strong text-white hover:bg-white/5`}>Go to the start</button>}
          </div>
        </div>
      </main>
    );
  }
}
