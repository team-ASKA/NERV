/** The record of who did what, in words. The person it was done to goes where {who} is, or else at the end. */
const WORDS: Record<string, string> = {
  'account.created': 'made an account for', 'account.deleted': 'deleted their account', 'account.password': 'changed their password', 'account.reset': 'chose a new password from a link',
  'account.totp_on': 'turned on the authenticator app', 'account.totp_off': 'turned off the authenticator app', 'account.update': 'changed their own details',
  'account.reset-password': 'made a password link for', 'account.reset-link': 'made a password link for', 'account.admin': 'made {who} an administrator', 'account.sign-out': 'signed {who} out everywhere', 'account.remove-second-factor': 'removed the authenticator app of', 'account.changed': 'changed the account of', 'account.closed': 'closed the account of', 'account.reopened': 'opened the account of {who} again',
  'announcement.created': 'posted an announcement', 'announcement.deleted': 'removed an announcement', 'assignment.created': 'gave an assignment', 'assignment.deleted': 'removed an assignment',
  'batch.created': 'made a batch', 'batch.edited': 'changed a batch', 'batch.archived': 'archived a batch', 'batch.restored': 'brought a batch back', 'batch.deleted': 'deleted a batch',
  'batch.link-open': 'opened a class link', 'batch.link-close': 'closed a class link', 'batch.link-replace': 'replaced a class link',
  'consent.self': 'agreed to the terms', 'consent.guardian_pending': 'agreed, and needs a guardian’s form',
  'device.registered': 'registered a device', 'device.renewed': 'registered the same device again', 'device.waiting': 'signed in on a new device', 'device.approve': 'approved a device', 'device.remove': 'removed a device',
  'institute.contact': 'changed the contact details', 'institute.fair_play': 'changed the fair play check', 'institute.moods_on': 'let the interviewer notice how students come across', 'institute.moods_off': 'stopped the interviewer from noticing how students come across', 'institute.created': 'added the institute', 'institute.edited': 'changed the institute’s limits', 'institute.suspended': 'suspended the institute', 'institute.active': 'opened the institute again',
  'lesson.draft-all': 'asked for lesson drafts', 'lesson.rewritten': 'had a lesson rewritten', 'lesson.edited': 'saved a lesson', 'lesson.approved': 'approved a lesson',
  'mark.corrected': 'changed a mark', 'mark.restored': 'put the AI’s mark back', 'report.comment': 'commented on a report', 'report.fair_play': 'looked at the fair play notes',
  'member.joined': 'joined', 'member.requested': 'asked to join', 'member.approve': 'let {who} in', 'member.reject': 'turned down', 'member.pause': 'paused', 'member.resume': 'resumed', 'member.leave': 'marked {who} as left',
  'member.restore': 'brought {who} back', 'member.erased': 'erased everything about a student', 'member.confirm-guardian': 'confirmed the guardian’s form for', 'member.reset-consent': 'asked for consent again from', 'member.invite': 'made a join link for',
  'member.reset-link': 'made a password link for', 'member.sign-out': 'signed {who} out everywhere', 'member.edited': 'changed the details of', 'member.set-batch': 'moved {who} to another batch',
  'question.created': 'wrote a question', 'question.drafted': 'asked for question drafts', 'question.edited': 'changed a question', 'question.approved': 'approved questions', 'question.rejected': 'rejected questions', 'question.draft': 'sent questions back to draft',
  'cet.created': 'wrote a test question', 'cet.imported': 'brought in test questions', 'cet.edited': 'changed a test question', 'cet.approved': 'approved test questions', 'cet.rejected': 'rejected test questions', 'cet.draft': 'sent test questions back to draft',
  'staff.added': 'added {who} to the staff', 'staff.edited': 'changed the details of', 'staff.pause': 'paused', 'staff.resume': 'resumed', 'staff.leave': 'removed {who} from the staff', 'staff.restore': 'brought {who} back to the staff',
  'staff.invite': 'made a join link for', 'staff.reset-password': 'made a password link for', 'staff.sign-out': 'signed {who} out everywhere', 'students.added': 'added students', 'students.exported': 'downloaded the student list',
};

/** Things people do for themselves: naming them twice reads oddly. And one after which there is no name. */
const OWN = new Set(['member.joined', 'member.requested', 'consent.self', 'consent.guardian_pending', 'device.registered', 'device.renewed', 'device.waiting', 'account.update', 'account.password', 'account.reset', 'account.deleted', 'member.erased']);

export function logWords(l: { action: string; by: string; about?: string | null; detail: Record<string, unknown> }): string {
  const verb = WORDS[l.action] ?? l.action.replace(/[._-]/g, ' ');
  const other = l.about && l.about !== l.by && !OWN.has(l.action) ? l.about : null;
  const about = other ? ` ${other}` : '';
  const d = l.detail;
  const extra =
    typeof d.name === 'string' ? `: ${d.name}`
    : typeof d.title === 'string' ? `: ${d.title}`
    : typeof d.label === 'string' ? `: ${d.label}`
    : typeof d.count === 'number' ? ` (${d.count})`
    : l.action === 'mark.corrected' ? ` from ${String(d.from ?? 'none')} to ${String(d.to)} for` : '';
  // "changed a mark from 1 to 3 for Asha", "approved a device: Chrome on Android for Asha"
  if (l.action === 'mark.corrected') return `${verb}${extra}${about || ' a student'}`;
  if (/^(device\.(approve|remove)|report\.|mark\.)/.test(l.action)) return `${verb}${extra}${about ? ` for${about}` : ''}`;
  if (verb.includes('{who}')) return `${verb.replace('{who}', other ?? 'someone')}${extra}`;
  // "made a join link for", with nobody named.
  return `${verb}${about || (/ (for|of|from)$/.test(verb) ? ' someone' : '')}${extra}`;
}
