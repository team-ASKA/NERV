/** Links that were just made. They are not kept readable anywhere, so this is the one time to send them. */
import { useState } from 'react';
import { Download, MessageCircle } from 'lucide-react';
import { toCsv } from '../../shared/csv';
import { saveFile } from '../api/client';
import { CopyButton, mobile } from './parts';
import { Button, Modal, buttonClass } from './ui';

export interface MadeLink {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  joinCode?: string;
  resetToken?: string;
}

export interface Links {
  people: MadeLink[];
  /** The institute's name, for the message. */
  institute: string;
  hours?: number;
}

const linkOf = (p: MadeLink) => (p.joinCode ? `${location.origin}/join#${p.joinCode}` : `${location.origin}/reset#${p.resetToken}`);
const messageOf = (p: MadeLink, institute: string, hours = 24) =>
  `Hello ${p.name.split(' ')[0] || 'there'}, ${p.joinCode ? `this is your link to join ${institute} on NERV. It works once and only for you:` : `use this link to choose a new password for NERV. It works for ${hours} hours:`}\n${linkOf(p)}`;
/**
 * WhatsApp's own address for a message to a number. Opened only when the teacher presses it, and only for a
 * number with its country: without one, WhatsApp would take the first digits for a country and write to a stranger.
 */
const whatsApp = (p: MadeLink, text: string) => (/^\+\d{8,15}$/.test(p.phone ?? '') ? `https://wa.me/${p.phone!.slice(1)}?text=${encodeURIComponent(text)}` : null);

export function LinksOnce({ made, onClose }: { made: Links | null; onClose: () => void }) {
  if (!made) return null;
  const { people, institute, hours } = made;
  const joining = people.some((p) => p.joinCode);
  const file = () =>
    saveFile(new Blob([`\ufeff${toCsv(['Name', 'Mobile', 'Email', 'Link', 'Message'], people.map((p) => [p.name, p.phone, p.email, linkOf(p), messageOf(p, institute, hours)]))}`], { type: 'text/csv;charset=utf-8' }), joining ? 'join-links.csv' : 'password-links.csv');
  return (
    <Modal
      open
      onClose={onClose}
      closeOnBackdrop={false}
      size="lg"
      title={joining ? (people.length === 1 ? 'Join link ready' : `${people.length} join links ready`) : people.length === 1 ? 'Password link ready' : `${people.length} password links ready`}
      description={`Send each link to that person only. ${joining ? 'It works once.' : `It works for ${hours ?? 24} hours.`} For safety it cannot be shown again after you close this, but you can always make a new one.`}
      footer={<><Button variant="secondary" leftIcon={<Download size={15} aria-hidden />} onClick={file}>Download the list</Button><Button onClick={onClose}>Done</Button></>}
    >
      <ul className="divide-y divide-white/10">{people.map((p) => <Send key={p.id} to={p} message={messageOf(p, institute, hours)} />)}</ul>
    </Modal>
  );
}

function Send({ to: p, message }: { to: MadeLink; message: string }) {
  const [opened, setOpened] = useState(false);
  const chat = whatsApp(p, message);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <span className="min-w-0">
        <span className="block truncate text-[15px] text-white">{p.name}</span>
        <span className="block truncate font-mono text-[13px] tracking-[0.04em] text-calm">{p.joinCode ?? (mobile(p.phone) || p.email)}</span>
      </span>
      <span className="flex flex-wrap gap-2">
        {chat && (
          <a href={chat} target="_blank" rel="noreferrer noopener" onClick={() => setOpened(true)} className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            <MessageCircle size={14} aria-hidden /> {opened ? 'Opened' : 'WhatsApp'}
          </a>
        )}
        <CopyButton text={message} label="Copy message" />
        <CopyButton text={linkOf(p)} label="Copy link" variant="ghost" />
      </span>
    </li>
  );
}
