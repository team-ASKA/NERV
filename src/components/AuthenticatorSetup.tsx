/** Turning on a second factor: password, scan, confirm, keep the recovery codes. */
import { useState, type FormEvent } from 'react';
import { api, saveFile } from '../api/client';
import { useAction } from '../api/useApi';
import { CopyButton, Wrong } from './parts';
import { Qr } from './Qr';
import { Button, Input, PasswordInput } from './ui';

export function AuthenticatorSetup({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [made, setMade] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const go = useAction();

  if (codes) {
    const text = codes.join('\n');
    return (
      <div>
        <h2 className="text-[18px] font-semibold">Keep these recovery codes</h2>
        <p className="mt-2 max-w-[56ch] text-[14px] leading-[1.55] text-calm">If you lose the app, each of these signs you in once. They are shown only now. Keep them somewhere other than this device.</p>
        <ul className="mt-4 grid max-w-sm grid-cols-2 gap-x-6 gap-y-1.5 font-mono text-[15px] tracking-[0.06em] text-white">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <div className="mt-5 flex flex-wrap gap-2">
          <CopyButton text={text} label="Copy all" size="md" />
          <Button variant="secondary" onClick={() => saveFile(new Blob([`NERV recovery codes\n\n${text}\n`], { type: 'text/plain' }), 'nerv-recovery-codes.txt')}>Download</Button>
          <Button onClick={onDone}>I have saved them</Button>
        </div>
      </div>
    );
  }
  if (made) {
    const confirm = (e: FormEvent) => {
      e.preventDefault();
      void go.run(async () => setCodes((await api.post<{ recoveryCodes: string[] }>('/auth/totp/confirm', { code })).recoveryCodes));
    };
    return (
      <form onSubmit={confirm} className="grid gap-6 sm:grid-cols-[176px_1fr]">
        <Qr text={made.uri} label="QR code for your authenticator app" className="w-44 rounded-lg" />
        <div>
          <p className="max-w-[48ch] text-[14px] leading-[1.55] text-calm">Scan this with Google Authenticator, Microsoft Authenticator or any app like them. Cannot scan? Type this key into the app:</p>
          <p className="mt-2 break-all font-mono text-[14px] tracking-[0.08em] text-white">{made.secret.match(/.{1,4}/g)?.join(' ')}</p>
          <div className="mt-5 max-w-[240px]"><Input label="Code shown by the app" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={7} error={go.problem ?? undefined} autoFocus /></div>
          <Button type="submit" className="mt-4" loading={go.busy}>Turn it on</Button>
        </div>
      </form>
    );
  }
  const start = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => setMade(await api.post<{ secret: string; uri: string }>('/auth/totp/start', { password })));
  };
  return (
    <form onSubmit={start} className="max-w-sm space-y-4">
      <PasswordInput label="Your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required maxLength={200} />
      <Wrong>{go.problem}</Wrong>
      <Button type="submit" loading={go.busy}>Set up the app</Button>
    </form>
  );
}
