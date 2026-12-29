/**
 * The student's form: what a real panel has on the table in front of it. The
 * interviewer uses it for questions about this student, and never for a mark.
 *
 * Not asked for, on purpose: income, religion, caste, health.
 */

export const FORM_FIELDS = [
  { id: 'town', label: 'Where you are from', hint: 'Town and state', max: 80 },
  { id: 'board', label: 'School board', hint: 'CBSE, ICSE, or your state board', max: 60 },
  { id: 'marks', label: 'Your marks in Class 12', hint: 'For example: physics 78, chemistry 71, maths 82, English 80', max: 160 },
  { id: 'subject', label: 'Favourite subject', hint: 'One subject', max: 40 },
  { id: 'weak', label: 'The subject with your lowest marks', hint: 'The panel will see it anyway', max: 40 },
  { id: 'gap', label: 'A gap year, if you had one', hint: 'What you did in it. Leave it empty if there was none', max: 200 },
  { id: 'hobby', label: 'A hobby you can talk about', hint: 'One that you really have: they will ask', max: 60 },
  { id: 'sport', label: 'A sport or game you play', hint: '', max: 40 },
  { id: 'relative', label: 'Somebody you know at sea', hint: 'For example: your uncle. No name needed', max: 60 },
  { id: 'family', label: 'Your family, in one or two sentences', hint: 'As you would say it to a panel', max: 300 },
  { id: 'proud', label: 'Something you are proud of', hint: 'NCC, a prize, a job, something you built', max: 200 },
  { id: 'applied', label: 'Other companies you applied to', hint: 'And how it went', max: 200 },
] as const;

export type FormField = (typeof FORM_FIELDS)[number]['id'];
export type Form = Partial<Record<FormField, string>>;

// eslint-disable-next-line no-control-regex
const one = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>{}[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');

/** Whatever came in, made safe to store and to put in front of a model. */
export function cleanForm(raw: unknown): Form {
  const out: Form = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const f of FORM_FIELDS) {
    const v = one((raw as Record<string, unknown>)[f.id], f.max);
    if (v) out[f.id] = v;
  }
  return out;
}

/** The form for the interviewer's eyes, or nothing when it is empty. */
export const formText = (form: Form | null | undefined): string =>
  FORM_FIELDS.flatMap((f) => (form?.[f.id] ? [`${f.label}: ${form[f.id]!.replace(/[.\s]+$/, '')}.`] : [])).join(' ');

/** Things said about "you" in the form are said to the student: "my uncle" becomes "your uncle". */
const toThem = (v: string): string => v.replace(/[.\s]+$/, '').replace(/^my\b/i, 'your').replace(/\bmy\b/g, 'your');

/** A blank with a condition in front: {?gap} only with one, {!relative} only without one. Words in brackets inside: {hobby}. */
const CONDITION = /\{([?!])(\w+)\}/g;
const BLANK = /\{(\w+)\}/g;

export interface Filled {
  text: string;
  /** Something of the student's own is in it, so it is not kept as a recording. */
  personal: boolean;
}

/** The question with its blanks filled in, or null when it does not fit this student or this room. */
export function fillIn(text: string, form: Form | null | undefined, company?: string): Filled | null {
  let fits = true;
  let personal = false;
  // Without any form nobody knows whether there was a gap or an uncle at sea.
  const known = Boolean(form && Object.keys(form).length);
  const plain = text.replace(CONDITION, (_, sign: string, field: string) => {
    const has = Boolean(form?.[field as FormField]);
    if (!known || has !== (sign === '?')) fits = false;
    return '';
  });
  const out = plain.replace(BLANK, (_, field: string) => {
    if (field === 'company') {
      if (!company) fits = false;
      return company ?? '';
    }
    const v = form?.[field as FormField];
    if (!v) fits = false;
    else personal = true;
    return v ? toThem(v) : '';
  });
  return fits ? { text: out.trim(), personal } : null;
}

/** For lists and reviewers: the blanks as they would be read. */
export const showBlanks = (text: string): string => text.replace(CONDITION, '').replace(BLANK, (_, f: string) => `[${f === 'company' ? 'the company' : FORM_FIELDS.find((x) => x.id === f)?.label.toLowerCase() ?? f}]`);
