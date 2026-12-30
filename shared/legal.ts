/**
 * Wording that has legal weight, kept in one place so approved text can be
 * dropped in.
 *
 * The version a student agreed to is stored with their consent. Change it when
 * the points or the guardian's note change in meaning: every student then reads
 * and agrees again before the next interview, and for those under 18 the
 * teacher confirms a new form.
 */

export const CONSENT_VERSION = '2027-01.5';

/** What a student reads before their first interview. */
export const CONSENT_POINTS: readonly string[] = [
  'You talk to an AI interviewer, not a person. It can make mistakes, and your teacher can correct its marks.',
  'Your voice is sent to a speech service to be turned into text. NERV keeps the text. It keeps the sound of your answers only if your institute has switched this on, only for full interviews, and for 30 days. The page tells you before such an interview begins, and you can remove the sound in the report.',
  'An AI also keeps a map of what you know: which ideas you have understood, which you mix up, and how you usually answer. The next interviews and your practice go by it. You and your teachers can see it, and you can take out anything that is not right.',
  'Your teachers can read your answers, marks and reports.',
  'You can fill in a form about yourself, as companies ask for: school, marks, hobbies, family. The interviewers ask about what is in it. Your teachers do not see the form, but they can read your answers.',
  'The interviewer goes by how you come across: whether you sound keen, sure, unsure or nervous. Your own device works this out from your voice and, when your camera is on, from your face. It is an estimate and can be wrong. It never changes your marks. Your teachers see it in the report, and you can switch it off before any interview.',
  'In some interviews your own device checks your camera picture for fair play: whether you are in it, whether someone else is, and whether you look at the screen. The picture is never sent or saved, and nobody is recognised by their face.',
  'During an interview NERV notes when you leave the page or paste an answer. You and your teachers can read these notes. They do not change your marks.',
  'Do not say or write private things about your health, religion, caste or money. You are never marked on them.',
  'You can download or delete your data from Settings at any time.',
];

/**
 * What NERV keeps about people, in plain words, for the page /privacy. These are
 * facts about how the software behaves, so change them when the software does.
 */
export const KEPT: ReadonlyArray<{ title: string; points: readonly string[] }> = [
  {
    title: 'What is kept',
    points: [
      'Your name, your mobile number or email, your roll number and your batch. If you are under 18, also the name of a parent or guardian and how to reach them.',
      'The words of your answers, the marks and reports made from them, and what your teacher writes about them.',
      'A map of what you know, made by an AI from your answers: ideas you have understood or mix up, with a few of your own words, how you usually answer, and what to practise next. It never changes a mark, and you can take out what is not right on the page Training.',
      'What you write in the form about yourself, if you fill it in. You can change or empty it at any time.',
      'If you tell us after a real interview what a company asked you: the company, the date and the questions. Your teachers see that it came from you. Whoever looks after the questions sees it without your name, and a question from it may later be asked in practice.',
      'Your answers in written tests, with the time and the result.',
      'If your institute has switched it on: the sound of your spoken answers in full interviews, for 30 days. You and your teachers can hear it in the report, and you can remove it there. Safety copies do not contain it.',
      'How you came across in each answer, for example “unsure” or “nervous”, with a few numbers about your voice and face, and averages of how you usually sound and look, so that you are only compared with yourself. Nothing of this is made or kept while it is switched off.',
      'Which phone or computer you use, when you signed in, and from which internet address.',
      'If your institute uses the fair play check: when you left the page during an interview, when your face was not in the picture or someone else was, and for how long you faced the screen. These are times and numbers, never a picture.',
    ],
  },
  {
    title: 'What is not kept',
    points: [
      'Recordings of you, unless your institute has switched on the sound of answers. Then the page says so before the interview begins. In all other interviews your voice is turned into text while you speak, and the sound is not stored.',
      'Pictures of you. Your camera picture never leaves your device. Your own device looks at it, for the fair play check and for how you come across, and forgets it at once. Only a few numbers are sent. Nobody is recognised by their face.',
      'There is no advertising here, and nobody else follows what you do on this site.',
    ],
  },
  {
    title: 'Who can see it',
    points: [
      'Your teachers, the owner of your institute, and the people who run NERV. Other students cannot. Your teachers do not see the form about yourself.',
      'Amazon Web Services does part of the work, in its data centres in Australia. It turns speech into text and text into speech, and runs the AI that replies and marks. If its AI cannot answer, Google or another AI service may reply instead. They get what you say, and what your form says when it matters for a question, without your name or number attached, and have terms of their own.',
    ],
  },
  {
    title: 'For how long',
    points: [
      'Until you delete your account, or your institute deletes it after you have left. It does not happen by itself when a course ends.',
      'Your name, form, answers, marks, reports and sound are then erased at once.',
      'Safety copies of the whole system are made every few hours. The last one that still contains you is gone two months later.',
    ],
  },
  {
    title: 'What you can do',
    points: ['Under Settings you can download everything NERV has about you, correct your details, and delete your account.'],
  },
  {
    title: 'Cookies',
    points: ['There are two. One keeps you signed in. The other remembers that you have signed in on this browser before, so that somebody guessing your password cannot lock you out, and so that your own phone is known again after a long break.'],
  },
];

export const GUARDIAN_NOTE = 'A parent or guardian must agree too. Your teacher will confirm their signed form before you can start.';
