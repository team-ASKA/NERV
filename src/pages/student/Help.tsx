/** For a student who is new, or stuck: try the microphone, and the questions everybody asks. */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronDown, HelpCircle, Video, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { Shell } from '../../components/Shell';
import { PageTitle, Quiet, Section, Stage, textLink } from '../../components/parts';
import { IconTile } from '../../components/visual';
import { Button } from '../../components/ui';
import { useSession } from '../../session/SessionContext';
import { useGear } from '../../voice/useGear';
import { MicCheck } from '../interview/MicCheck';
import { useCamera } from '../interview/useCamera';

const go = 'text-white underline underline-offset-4';

const ANSWERS: Array<{ q: string; a: ReactNode }> = [
  { q: 'Where do I begin?', a: <>Open <Link to="/dashboard" className={go}>Home</Link>. It has a plan for today: a lesson, a few practice answers and an interview. Do them in that order, or go straight to the interview.</> },
  { q: 'What happens in an interview?', a: 'The interviewer asks aloud and you answer aloud. Your words appear on the screen. If an answer is thin they ask why, and if you are stuck they give a hint. Take your time: a pause does not end your turn.' },
  { q: 'I did not catch the question.', a: 'Say “Sorry, can you repeat that?”, or press Say again. It costs nothing.' },
  { q: 'I cannot speak here, or have no microphone.', a: 'Press Type, or choose “Type my answers instead” before you start. You are marked in the same way.' },
  { q: 'I cannot hear them well.', a: 'Every question is also written on the screen. You can make all text larger in Settings.' },
  { q: 'How are the marks made?', a: 'Each answer gets 0 to 4 marks against a list of points for that question. The report shows the words you were marked on, what was missing and a better answer. An AI does this, so it can be wrong: your teacher can change any mark.' },
  { q: 'What is the training ground?', a: <>NERV reads your answers and draws a <Link to="/training" className={go}>map of what you know</Link>: which ideas are solid, shaky or missing. Your next interviews and practice go by it. If it has something wrong, press “Not right?” and it is gone.</> },
  { q: 'What about how I come across?', a: 'If you allow it, the interviewer goes by your voice, words and face to help more or dig deeper. It is an estimate and never changes a mark. The camera picture stays on your device.' },
  { q: 'My internet stopped in the middle.', a: <>Your answers are saved as you give them. Open <Link to="/interviews" className={go}>Interviews</Link> again and choose Carry on. It stays open for three hours.</> },
  { q: 'I have a new phone or laptop.', a: 'Just sign in on it. You can use any device, and the previous one is signed out automatically.' },
  { q: 'Something in a lesson or a question looks wrong.', a: 'Tell your teacher. Lessons that say “written by AI” have not been checked by a person yet.' },
];

export default function Help() {
  const { site } = useSession();
  const gear = useGear();
  const camera = useCamera();
  const [sound, setSound] = useState<'idle' | 'played' | 'failed'>('idle');
  const play = async () => {
    try {
      const s = await gear.openSound();
      if (!s) throw new Error();
      await s.chime();
      setSound('played');
    } catch {
      setSound('failed');
    }
  };
  return (
    <Shell width="read" title="Help">
      <PageTitle note="Try this once on the device you practise with. Nothing here is recorded or marked.">Help</PageTitle>
      <Stage className="mt-6">
        <div className="flex items-center gap-3">
          <IconTile icon={Volume2} tone="blue" size="md" />
          <h2 className="font-montserrat text-[20px] font-bold tracking-[-0.02em]">Test your microphone, sound and camera</h2>
        </div>
        <MicCheck gear={gear} />
        <div className="mt-6 flex flex-wrap gap-3">
          <Button variant="secondary" leftIcon={<Volume2 size={16} aria-hidden />} onClick={() => void play()}>Play a sound</Button>
          <Button variant="secondary" leftIcon={<Video size={16} aria-hidden />} onClick={camera.toggle}>{camera.on ? 'Turn the camera off' : 'Turn on my camera'}</Button>
        </div>
        <p role="status" className="mt-3 text-[14px] text-calm">{sound === 'played' ? 'You should have heard two notes. If not, turn up the volume, or check which speaker your device uses.' : sound === 'failed' ? 'This browser cannot play sound here. Try the newest Chrome.' : ''}</p>
        {camera.problem && <p role="alert" className="mt-2 max-w-[56ch] text-[14px] leading-[1.5] text-calm">{camera.problem}</p>}
        {camera.on && <video ref={camera.view} autoPlay muted playsInline aria-label="Your camera, seen only by you" className="mt-4 aspect-[4/3] w-[240px] max-w-full -scale-x-100 rounded-[10px] bg-[#000] object-cover" />}
      </Stage>

      <Section title="Questions students ask">
        <div className="space-y-2">
          {ANSWERS.map(({ q, a }) => (
            <details key={q} className="group overflow-hidden rounded-[12px] border border-border bg-surface shadow-[var(--lift)]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 text-[14.5px] font-semibold hover:bg-primary/40">
                <span className="flex items-center gap-2.5">
                  <HelpCircle size={16} className="shrink-0 text-calm-faint" aria-hidden />
                  <span>{q}</span>
                </span>
                <ChevronDown size={16} className="shrink-0 text-calm transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="border-t border-border bg-primary/30 px-4 py-3.5 text-[14px] leading-[1.6] text-calm">{a}</p>
            </details>
          ))}
        </div>
      </Section>
      <Quiet className="mt-6">Still stuck? Ask your teacher{site.support && <>, or write to <span className="text-white">{site.support}</span></>}. <Link to="/privacy" className={textLink}>What NERV keeps about you</Link></Quiet>
    </Shell>
  );
}
