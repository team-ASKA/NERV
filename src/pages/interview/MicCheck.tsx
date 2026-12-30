/** Turns the microphone on and says whether it hears them. */
import { Check, Mic } from 'lucide-react';
import { Wrong } from '../../components/parts';
import { Button } from '../../components/ui';
import type { Gear } from '../../voice/useGear';
import { MicLevel } from './RoomScreen';

export function MicCheck({ gear }: { gear: Gear }) {
  if (gear.mic === 'off' || gear.mic === 'problem') {
    return (
      <>
        <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">Your browser will ask for permission. Choose Allow.</p>
        <Wrong className="mt-3">{gear.problem}</Wrong>
        <Button className="mt-4" variant="secondary" leftIcon={<Mic size={16} aria-hidden />} onClick={() => void gear.openMic()}>{gear.mic === 'problem' ? 'Try again' : 'Turn on my microphone'}</Button>
      </>
    );
  }
  return (
    <div className="mt-4 flex items-center gap-3 text-[15px]" role="status">
      {gear.heard ? <Check size={20} className="shrink-0 text-success" aria-hidden /> : <MicLevel gear={gear} on={gear.mic === 'ready'} className="!min-w-0 !flex-none !px-0 [&]:text-white" />}
      <p className={gear.heard ? 'text-white' : 'text-calm'}>
        {gear.mic === 'opening' ? 'Turning on your microphone' : gear.heard ? 'We can hear you.' : gear.dead ? 'Nothing is coming through. Check that the microphone is not muted.' : 'Say your name, to check that we can hear you.'}
      </p>
    </div>
  );
}
