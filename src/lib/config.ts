/** Browser runtime config: validated, never throws at import, no secrets. */

export type DemoMode = 'off' | 'mock';

/**
 * Vite only substitutes env values where the code literally reads
 * `import.meta.env.NAME`. Reading through an alias (`const meta = import.meta`)
 * yields nothing in dev or in production builds, so every value is listed
 * here statically, once.
 */
const ENV: Record<string, string | undefined> = {
  VITE_DEMO_MODE: import.meta.env.VITE_DEMO_MODE,
  VITE_API_URL: import.meta.env.VITE_API_URL,
  VITE_EMOTION_PROVIDER: import.meta.env.VITE_EMOTION_PROVIDER,
};

function env(key: string): string {
  return (ENV[key] ?? '').trim();
}

export const appConfig = {
  get demoMode(): DemoMode {
    return env('VITE_DEMO_MODE') === 'mock' ? 'mock' : 'off';
  },
  get apiBase(): string {
    return env('VITE_API_URL').replace(/\/$/, '');
  },
  get emotionProvider(): string {
    return env('VITE_EMOTION_PROVIDER') || 'mediapipe';
  },
  get isProduction(): boolean {
    try {
      return import.meta.env.PROD === true;
    } catch {
      return false;
    }
  },
};

export function demoAllowed(): boolean {
  if (appConfig.isProduction && appConfig.demoMode !== 'off') return false;
  return appConfig.demoMode === 'mock';
}

export function apiUrl(path: string): string {
  if (!path.startsWith('/')) path = `/${path}`;
  return `${appConfig.apiBase}${path}`;
}
