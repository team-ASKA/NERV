/**
 * What the API answers, in one place. The server's handlers are declared to
 * return these and the pages read them, so neither side can change a shape
 * without the other failing to compile.
 */

import type { Across, Step } from './across.js';
import type { CetResult } from './cet/engine.js';
import type { DriveStatus, DriveTrackStatus } from './drives.js';
import type { EssayBreakdown, EssayCategory, EssayFeedback } from './essays.js';
import type { MoodKind, Sign } from './mood.js';
import type { PfResult, SjtResult } from './psychometric.js';
import type { Ready } from './ready.js';
import type { Paper, PaperSection, Subject } from './cet/papers.js';
import type { Round } from './rounds.js';
import type { Form } from './form.js';
import type { CourseKind, PanelStyle, SessionKind, Standing } from './learning.js';
import type { LessonContent } from './lessons.js';
import type { Panelist } from './panel.js';
import type { FairPlay, Notice, NoticeKind, Seen, WatchLevel } from './watch.js';

/** Dates travel as text: a moment as ISO time, a day as YYYY-MM-DD. */
export type Moment = string;
export type Day = string;

// ---------------------------------------------------------------------------
// The person
// ---------------------------------------------------------------------------

export type Consent = 'needed' | 'self' | 'guardian_pending' | 'guardian_confirmed';
export type MemberStatus = 'invited' | 'requested' | 'active' | 'paused' | 'left';
export type Role = 'owner' | 'teacher' | 'student';
export type PlatformRole = 'admin' | 'reviewer';

export interface Site {
  /** Whether a forgotten password can be reset by email here. */
  resetByEmail: boolean;
  support: string;
}

export interface Me {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  platformRole: PlatformRole | null;
  platformAdmin: boolean;
  hasTotp: boolean;
  mfaNeeded: 'setup' | 'code' | null;
  role: Role | null;
  memberStatus: MemberStatus | null;
  institute: { id: string; name: string } | null;
  batch: { id: string; name: string; startsOn: Day; endsOn: Day } | null;
  week: number | null;
  course: string | null;
  consentStatus: Consent | null;
  /** They agreed to an earlier wording. */
  consentAgain: boolean;
  block: { code: 'no_access' | 'consent_required'; message: string } | null;
}

export interface MeView {
  me: Me | null;
  site: Site;
}

export interface SessionsView {
  sessions: Array<{ id: string; what: string; since: Moment; lastSeenAt: Moment; current: boolean }>;
}

export interface JoinCheck {
  institute: string;
  role: Role;
  name: string;
  batch: { name: string; startsOn: Day } | null;
  /** Partly hidden: enough to recognise, not enough to learn. */
  email: string | null;
  phone: string | null;
  hasAccount: boolean;
}

export interface ClassCheck {
  institute: string;
  batch: string;
  course: string | null;
  starts: string;
}

// ---------------------------------------------------------------------------
// The student
// ---------------------------------------------------------------------------

export interface TopicState {
  id: string;
  name: string;
  round: Round;
  safety: boolean;
  standing: Standing;
  attempts: number;
}

export interface PlanView {
  kind: SessionKind;
  week: number | null;
  benchmark: boolean;
  style: PanelStyle;
  /** The company room it is held in. */
  company: string | null;
  rounds: Array<{ round: Round; people: Panelist[]; questions: number; maxTurns: number; done: boolean }>;
}

export interface AssignmentForStudent {
  id: string;
  title: string;
  note: string;
  type: 'interview' | 'practice' | 'lesson' | 'test';
  kind: CourseKind | null;
  company: string | null;
  amount: number | null;
  /** For a test: a paper's id, 'subject:physics' or 'topic:physics.motion'. */
  paper: string | null;
  topicId: string | null;
  topic: string | null;
  dueOn: Day;
  doneAt: Moment | null;
  soFar: number;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  author: string;
  at: Moment;
  read: boolean;
}

export interface InterviewPoint {
  id: string;
  kind: SessionKind | null;
  date: Moment;
  benchmark: boolean;
  percent: number | null;
}

export interface LearnHome {
  week: { number: number; of: number; title: string; benchmark: boolean; done: CourseKind[] } | null;
  next: { kind: CourseKind; label: string };
  kinds: Array<{ kind: CourseKind; label: string; minutes: number; questions: number }>;
  allowance: { today: number; perDay: number; total: number; limit: number | null };
  active: { id: string; startedAt: Moment; plan: PlanView } | null;
  topics: Array<TopicState & { due: boolean; thisWeek: boolean }>;
  /** The day's plan: one lesson, a few answers, ten written questions, then the interview. */
  today: {
    /** Read today, or the next one to read. Null when nothing is left to read. */
    lesson: { id: string; name: string; read: boolean } | null;
    practice: { done: number; of: number };
    /** Null when their course needs no written test. */
    written: { done: number; of: number; topic: { id: string; name: string } | null } | null;
  };
  /** They have filled in the form the panel reads. */
  formFilled: boolean;
  history: InterviewPoint[];
  mistakes: number;
  practiceDone: number;
  streak: number;
  assignments: AssignmentForStudent[];
  announcements: Announcement[];
  comments: Array<{ interviewId: string; author: string; at: Moment }>;
  /** Live teacher-conducted tests available to this student. */
  liveTests: StudentCustomTest[];
  /** Count of resources (ebooks, PDFs, question banks) available in the student's institute. */
  resourcesCount: number;
}

/** One idea under a topic, found in what the student said. */
export interface Idea {
  id: string;
  topicId: string;
  name: string;
  state: 'solid' | 'shaky' | 'gap';
  /** How it stood when it was first seen. */
  first: 'solid' | 'shaky' | 'gap';
  /** To the student. */
  note: string;
  /** Their own words, or empty. */
  quote: string;
  /** One sentence to remember, from a sitting with the coach, or empty. */
  keep: string;
  /** 0 is missing, 1 is certain. */
  strength: number;
  /** Another topic the same misunderstanding touches. */
  also: string | null;
  times: number;
  at: Moment;
}

/** What the learning agent makes of it all. */
export interface Mind {
  message: string;
  habits: Array<{ text: string; good: boolean }>;
  focus: Array<{ topicId: string; topic: string; why: string }>;
  /** Answers it has read. */
  answers: number;
  /** One misunderstanding behind several ideas. */
  pattern: { text: string; ideas: string[] } | null;
  /** What it did, newest first. */
  log: Array<{ at: Moment; text: string }>;
  at: Moment;
}

/** What the coach does next: explain another way, ask something smaller, a new situation, the end. */
export type CoachMove = 'explain' | 'question' | 'apply' | 'hint' | 'simpler' | 'show' | 'correct' | 'answer' | 'back' | 'end';
export type CoachVerdict = 'right' | 'partly' | 'wrong' | 'asked' | 'off' | 'unsafe';
export interface CoachStep {
  by: 'coach' | 'you';
  text: string;
  /** The question at the end of what the coach says. */
  ask: string;
  move: CoachMove | null;
  verdict: CoachVerdict | null;
}
/** A few minutes with the coach on one idea. */
export interface CoachView {
  id: string;
  topicId: string;
  topic: string;
  ideaId: string | null;
  idea: string;
  state: Idea['state'] | null;
  strength: number | null;
  mode: 'teach' | 'test';
  steps: CoachStep[];
  /** Right answers. The second one, in a new situation, ends it. */
  rights: number;
  done: boolean;
  keep: string;
  at: Moment;
}

/** The training ground: a map of what this student knows. */
export interface KnowledgeView {
  topics: Array<TopicState & { due: boolean; thisWeek: boolean; read: boolean }>;
  /** [what comes first, what builds on it]. */
  links: Array<[string, string]>;
  ideas: Idea[];
  mind: Mind | null;
  /** New answers are being read right now. */
  thinking: boolean;
  /** Answers not read yet. */
  unread: number;
  /** A talk with the coach that was left open today. */
  open: { id: string; topicId: string; idea: string } | null;
}

export interface CourseView {
  week: number | null;
  course: string | null;
  startsOn: Day | null;
  weeks: Array<{
    week: number;
    title: string;
    summary?: string;
    benchmark: boolean;
    customized?: boolean;
    topics: Array<TopicState & { read: boolean }>;
    customTopics?: Array<{ id: string; name: string; round: 'technical' | 'core' | 'hr' }>;
  }>;
  extra: Array<TopicState & { read: boolean }>;
  resources: ResourceItem[];
}

export interface LessonView extends LessonContent {
  topicId: string;
  topic: string;
  round: Round;
  safety: boolean;
  /** Read and approved by a person. */
  checked: boolean;
  version: number;
  read: boolean;
}

export interface ProgressView {
  interviews: InterviewPoint[];
  benchmarks: InterviewPoint[];
  average: number | null;
  band: string | null;
  answered: number;
  streak: number;
  activeDays: Day[];
  rounds: Array<{ round: Round; marked: number; percent: number | null }>;
  topics: Array<TopicState & { lastMark: number | null; lastAt: Moment | null }>;
}

export interface PracticeQuestion {
  id: string;
  topicId: string;
  topic: string;
  text: string;
  level: number;
  lastMark: number | null;
  /** What they mixed up on this topic before, from the learning agent. */
  remember: string | null;
}

export interface PracticeResult {
  id: string;
  mark: number | null;
  label: string;
  reason: string;
  better: string;
  unsafe: boolean;
  points?: string;
  standing?: Standing;
  /** False for a second try on the same day, which does not move the topic. */
  counted?: boolean;
}

export interface InterviewView {
  id: string;
  status: string;
  startedAt: Moment;
  currentRound: Round | null;
  plan: PlanView;
  titles: Partial<Record<Round, string>>;
  /** What the fair play check watches in it. */
  watch: WatchLevel | null;
  /** The interviewer may notice how the student comes across, unless they switch it off. */
  moods: boolean;
  /** The sound of the answers is kept for a month. */
  keepSound: boolean;
  /** The interview whose weakest answers are tried again. */
  retakeOf: string | null;
}

export interface FormView {
  form: Form;
  updatedAt: Moment | null;
}

export interface OpenInterview {
  interview: InterviewView;
  turns: Array<{ id: string; round: Round; role: 'interviewer' | 'candidate'; text: string; /** What of it is about the answer before. */ remark?: string }>;
}

export type ReportStatus = 'in_progress' | 'ready' | 'pending' | 'failed';

export interface InterviewList {
  items: Array<{
    id: string; kind: SessionKind | null; company: string | null; date: Moment; percent: number | null; minutes: number | null; week: number | null;
    benchmark: boolean; answered: number; comments: number; report: ReportStatus;
  }>;
  next: Moment | null;
}

export interface ReportComment {
  id: string;
  authorId: string | null;
  author: string;
  body: string;
  at: Moment;
}

export interface ReportAnswer {
  id: string;
  round: Round;
  topicId: string;
  topic: string;
  question: string;
  answer: string;
  /** Their own words that decided the mark, as they stand in the answer. Empty when there were none. */
  quote: string;
  /** Who asked. */
  by: Panelist;
  /** Where it can be heard, once for each time they spoke on it. */
  sounds: Array<{ id: string; ms: number; cut: boolean }>;
  /** In a second try: how the same question went the first time. */
  before: { mark: number | null; answer: string; quote: string; unsafe: boolean } | null;
  mark: number | null;
  label: string;
  reason: string;
  better: string;
  unsafe: boolean;
  corrected: boolean;
  /** How it came across, each time they spoke on it. Empty where nothing was read. */
  steps: Step[];
}

export interface FairPlayView {
  watch: WatchLevel;
  /** What the camera check saw in all. Null when only the page was watched. */
  camera: Seen | null;
  /** In the order they happened. */
  notices: Notice[];
  /** What stood out, strongest first. */
  look: NoticeKind[];
  /** `look` until a teacher has said that they looked at it. */
  state: 'clear' | 'look' | 'seen';
}

export interface ReportView {
  sessionId: string;
  kind: SessionKind;
  company: string | null;
  /** This is a second try at the weakest answers of that interview. */
  retakeOf: string | null;
  /** Second tries at the weakest answers of this one. */
  retakes: Array<{ id: string; date: Moment; ready: boolean }>;
  /** How many answers a second try would ask again. */
  weak: number;
  week: number | null;
  benchmark: boolean;
  date: Moment;
  minutes: number;
  percent: number | null;
  band: string | null;
  summary: string;
  communication: string;
  strengths: string[];
  priorities: Array<{ topicId: string; topic: string; action: string }>;
  rounds: Array<{ round: Round; title: string; percent: number | null; asked: number; answered: number }>;
  answers: ReportAnswer[];
  previous: { percent: number; date: Moment } | null;
  comments: ReportComment[];
  /** Null when this interview was not watched. */
  fairPlay: FairPlayView | null;
  /** How they came across in all. Null when nothing was read. */
  across: Across | null;
}

export interface ReportReply {
  status: ReportStatus | 'empty';
  report: ReportView | null;
}

// ---------------------------------------------------------------------------
// The written test
// ---------------------------------------------------------------------------

export interface CetTopicState {
  id: string;
  name: string;
  subject: Subject;
  standing: Standing;
  right: number;
  wrong: number;
  /** Questions there are on it. */
  questions: number;
  week: number | null;
}

export interface CbtFairPlay {
  tabSwitches: number;
  focusLosses: number;
  fullscreenExits: number;
}

export interface CohortStanding {
  rank: number;
  total: number;
  percentile: number;
  cohortAvg: number;
  topScore: number;
}

export interface CetPast {
  id: string;
  what: string;
  name: string;
  kind: 'practice' | 'test' | 'paper';
  date: Moment;
  percent: number | null;
  marks: number | null;
  size: number;
  answered: number;
  fairPlay?: CbtFairPlay | null;
}

export interface CetHome {
  /** False for graduate courses, which need no IMU-CET. Companies may still test them. */
  needed: boolean;
  week: number | null;
  weeks: Array<{ week: number; title: string; topics: string[]; test: { what: string; name: string } }>;
  papers: Array<Pick<Paper, 'id' | 'name' | 'minutes' | 'wrong' | 'basis' | 'note' | 'counts' | 'sections'> & { company: string | null; questions: number; ready: boolean; best: number | null; tries: number }>;
  subjects: Array<{ id: Subject; name: string; ready: boolean; best: number | null }>;
  topics: CetTopicState[];
  mistakes: number;
  active: { id: string; name: string; endsAt: Moment } | null;
  past: CetPast[];
}

export interface CetTopicView {
  topic: CetTopicState & { note: string; facts: string[] };
}

export interface CetQuestion {
  n: number;
  topicId: string;
  topic: string;
  subject: Subject;
  level: number;
  text: string;
  options: string[];
  given: number | null;
  /** Only once the test is over, or the answer was checked. */
  right?: number;
  solution?: string;
  /** The right answer was changed after this test was marked. */
  corrected?: boolean;
}

export interface CetAttempt {
  id: string;
  kind: 'practice' | 'test' | 'paper';
  what: string;
  name: string;
  startedAt: Moment;
  endsAt: Moment | null;
  /** The server's clock, so that a wrong one in the phone does no harm. */
  now: Moment;
  finishedAt: Moment | null;
  rev: number;
  wrong: number;
  sections?: readonly PaperSection[];
  fairPlay?: CbtFairPlay | null;
  standing?: CohortStanding | null;
  result: CetResult | null;
  questions: CetQuestion[];
}

export interface CetChecked {
  /** The first answer, which stays. */
  chosen: number;
  right: number;
  solution: string;
}

export interface TeachCet {
  students: Array<{ id: string; name: string; batchId: string | null; papers: CetPast[]; met: number; share: number | null; weak: string[] }>;
  /** How the whole group stands on each topic, over the last answer to every question. */
  topics: Array<{ id: string; name: string; subject: Subject; right: number; wrong: number; students: number; weak: number; percent: number | null }>;
  /** Questions most of them get wrong. */
  missed: Array<{ id: string; topicId: string; text: string; right: string; tried: number; wrong: number }>;
}

export interface TeachCetAttempt {
  student: { id: string; name: string };
  attempt: CetAttempt;
}

export interface CetBankView {
  topics: Array<{ id: string; name: string; subject: Subject }>;
  questions: Array<{
    id: string; topicId: string; subject: Subject; level: number; text: string; options: string[]; answer: number; solution: string; source: 'written' | 'made' | 'person';
    status: ReviewStatus; version: number; reviewedAt: Moment | null; reviewer: string | null; tried: number; percent: number | null;
  }>;
  /** Papers that could not be filled with approved questions only. */
  missing: string[];
}

export interface CetImport {
  added: number;
  skipped: Array<{ row: number; reason: string }>;
}

export type FieldStage = 'test' | 'psychometric' | 'interview' | 'medical';
export type FieldOutcome = 'waiting' | 'next' | 'selected' | 'not_selected';

export interface FieldQuestion {
  text: string;
  /** What a reviewer did with it. */
  state: 'new' | 'used' | 'set_aside';
  questionId?: string;
}

/** What a student was asked in a real interview or test. */
export interface FieldReport {
  id: string;
  /** An id from shared/companies.ts, or 'other'. */
  company: string;
  companyName: string;
  heldOn: Day;
  stage: FieldStage;
  outcome: FieldOutcome;
  questions: string[];
  notes: string;
  /** A reviewer has gone through it. */
  read: boolean;
  at: Moment;
}

export interface TeachFieldReport extends FieldReport {
  student: { id: string; name: string };
  batchId: string | null;
}

/** For the reviewer, who does not learn whose it was. */
export interface ReviewFieldReport {
  id: string;
  company: string;
  companyName: string;
  heldOn: Day;
  stage: FieldStage;
  institute: string | null;
  at: Moment;
  questions: Array<{ n: number; text: string; state: FieldQuestion['state']; like: Array<{ id: string; text: string; status: ReviewStatus }> }>;
}

// ---------------------------------------------------------------------------
// Teachers
// ---------------------------------------------------------------------------

export type AttentionReason = 'approve' | 'guardian' | 'unsafe' | 'fair_play' | 'not_started' | 'quiet' | 'low';

export interface TopicStanding {
  id: string;
  name: string;
  round: Round;
  safety: boolean;
  /** Students who have answered on it. */
  students: number;
  weak: number;
  percent: number;
}

export interface Seats {
  limit: number;
  used: number;
}

export interface DeliverySummary {
  /** Number of candidate answers with a mood reading in the window. */
  total: number;
  counts: Record<MoodKind, number>;
  /** Average meters (-1 to 1) across read answers. */
  energy: number;
  sureness: number;
  calm: number;
  /** Most frequent observed delivery signals. */
  topSigns: Array<{ sign: Sign; count: number }>;
}

export interface TeachOverview {
  institute: {
    id: string; name: string; status: 'active' | 'suspended'; maxDevices: number; dailySessions: number; totalSessions: number;
    contactName: string; contactPhone: string; contactEmail: string; fairPlay: FairPlay; moods: boolean; keepSound: boolean;
  };
  canManage: boolean;
  /** False for a teacher limited to some batches. */
  seesAll: boolean;
  seats: Seats;
  totals: {
    students: number;
    invited: number;
    activeThisWeek: number;
    interviews: number;
    average: number | null;
    averageDelta: number | null;
    interviewsThisWeek: number;
    practiceThisWeek: number;
    writtenAverage: number | null;
    writtenStudents: number;
    unsafeOpen: number;
    fairPlayOpen: number;
  };
  attention: Array<{ id: string; name: string; batchId: string | null; reason: AttentionReason; days?: number }>;
  batches: Array<{
    id: string; name: string; course: string | null; startsOn: Day; endsOn: Day; week: number | null;
    students: number; waiting: number; activeThisWeek: number; average: number | null;
    ready: number; unsafe: number;
  }>;
  topics: TopicStanding[];
  rounds: Array<{ round: 'technical' | 'core' | 'hr'; percent: number | null; students: number; weak: number; topics: number }>;
  recentInterviews: Array<{
    id: string; studentId: string; studentName: string; batchName: string | null;
    kind: SessionKind | null; company: string | null; date: Moment; percent: number | null;
    unsafe: number; fairPlay: FairPlayView['state'] | null; benchmark: boolean;
  }>;
  assignments: {
    open: number;
    overdue: number;
    done: number;
    total: number;
    items: Array<{ id: string; title: string; batchName: string | null; dueOn: Day; overdue: boolean; done: number; people: number }>;
  };
  written: {
    students: number;
    average: number | null;
    weakestSubject: { id: Subject; name: string; percent: number } | null;
  };
  delivery: DeliverySummary | null;
  /** Everyone active who has begun, for the four groups. */
  readiness: Array<{ id: string; name: string; average: number | null; ready: Ready }>;
  activity: Array<{ day: Day; interviews: number; practice: number; students: number }>;
}

export interface Benchmark {
  at: Moment;
  percent: number;
}

export interface JoinRequest {
  name: string;
  phone: string | null;
  email: string | null;
  rollNo: string;
  /** Matched someone already on the list. */
  listed: boolean;
}

export interface StudentLine {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  rollNo: string;
  status: MemberStatus;
  /** The account was deleted. Only that they were here is known. */
  erased: boolean;
  batchId: string | null;
  course: string | null;
  consent: Consent;
  hasNotes: boolean;
  linkUntil: Moment | null;
  request: JoinRequest | null;
  joinedAt: Moment | null;
  sessions: number;
  practice: number;
  lastActiveAt: Moment | null;
  average: number | null;
  last: number | null;
  benchmarks: Benchmark[];
  weakTopics: string[];
  safetyFlags: number;
  /** Written papers: how many, and the latest and best result in percent. */
  written: { done: number; last: number | null; best: number | null };
  /** Null for someone who has not joined, or has left. */
  ready: Ready | null;
}

export interface StudentList {
  students: StudentLine[];
  seats: Seats;
}

/** One person's new join link. The code is shown once and never again. */
export interface AddedPerson {
  id: string;
  row: number;
  name: string;
  phone: string | null;
  email: string | null;
  code: string | null;
}

export interface AddResult {
  added: AddedPerson[];
  skipped: Array<{ row: number; name: string; reason: string }>;
}

/** Someone who was just added, as they were saved, with their join link. */
export interface NewPerson {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  joinCode: string;
}

export interface ActionResult {
  saved: true;
  joinCode?: string;
  resetToken?: string;
  hours?: number;
}

export interface BulkResult {
  done: Array<{ id: string; name: string; phone: string | null; email: string | null; joinCode?: string; resetToken?: string }>;
  failed: Array<{ id: string; name: string; reason: string }>;
}

export interface StudentDetail {
  student: {
    id: string; name: string; email: string | null; phone: string | null; rollNo: string; status: MemberStatus; erased: boolean; batchId: string | null; batchName: string | null;
    course: string | null; effectiveCourse: string | null; joinedAt: Moment | null; addedAt: Moment; consent: Consent; consentAt: Moment | null;
    guardianName: string | null; guardianContact: string | null; notes: string; week: number | null; request: JoinRequest | null;
  };
  stats: { sessions: number; practice: number; average: number | null; last: number | null; lastActiveAt: Moment | null; benchmarks: Benchmark[]; safetyFlags: number; ready: Ready; written: StudentLine['written'] };
  rounds: Array<{ round: 'technical' | 'core' | 'hr'; percent: number | null; strong: number; weak: number; tried: number; total: number }>;
  delivery: DeliverySummary | null;
  topics: Array<TopicState & { lastMark: number | null; read: boolean }>;
  /** What the learning agent knows. The brief for the interviewer is among it, so that nothing is hidden from a teacher. */
  mind: (Mind & { brief: string }) | null;
  ideas: Idea[];
  /** Written tests and papers taken here, newest first. */
  tests: CetPast[];
  prep?: {
    psychometric: Array<{ id: string; kind: '16pf' | 'sjt'; overall: number; consistency: number | null; desirabilityFlag: boolean; createdAt: Moment }>;
    essays: Array<{ id: string; promptTitle: string; company: string | null; wordCount: number; score: number; pasted: boolean; createdAt: Moment }>;
    drives: Array<{ driveKey: string; status: DriveTrackStatus; updatedAt: Moment }>;
  };
  interviews: Array<{
    id: string; kind: SessionKind | null; company: string | null; date: Moment; percent: number | null; answered: number; unsafe: number; benchmark: boolean; comments: number; report: ReportStatus;
    fairPlay: FairPlayView['state'] | null;
  }>;
  signedIn: Array<{ what: string; lastSeenAt: Moment }>;
  assignments: Array<{ id: string; title: string; dueOn: Day; doneAt: Moment | null }>;
  timeline: Array<{ action: string; by: string; detail: Record<string, unknown>; at: Moment }>;
}

export interface BatchView {
  id: string;
  name: string;
  course: string | null;
  courseName: string | null;
  startsOn: Day;
  endsOn: Day;
  week: number | null;
  ended: boolean;
  archived: boolean;
  /** Null while the class link is closed. */
  joinCode: string | null;
  students: number;
  waiting: number;
}

export interface BatchList {
  batches: BatchView[];
  canEdit: boolean;
}

export interface BatchDetail {
  batch: BatchView;
  weeks: Array<{ week: number; title: string; benchmark: boolean; topics: string[] }>;
  topics: Array<{ id: string; name: string; round: Round; safety: boolean; percent: number | null; weak: number; tried: number; read: number }>;
  students: Array<{
    id: string; name: string; status: MemberStatus; sessions: number; average: number | null; benchmarks: Benchmark[];
    /** Topic id to [percent, answers]. */
    marks: Record<string, [number, number]>;
  }>;
}

export interface StaffLine {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: 'owner' | 'teacher';
  status: MemberStatus;
  /** The account was deleted. */
  erased: boolean;
  /** Null means every batch. */
  batchIds: string[] | null;
  lastSignInAt: Moment | null;
  secondFactor: boolean;
  linkUntil: Moment | null;
  you: boolean;
}

export interface TeachReport {
  student: { id: string; name: string };
  report: ReportView | null;
  status: ReportStatus;
  transcript: Array<{ round: Round; role: 'interviewer' | 'candidate'; text: string }>;
}

export interface AssignmentLine {
  id: string;
  title: string;
  note: string;
  type: 'interview' | 'practice' | 'lesson' | 'test';
  kind: CourseKind | null;
  company: string | null;
  amount: number | null;
  /** For a test: a paper's id, 'subject:physics' or 'topic:physics.motion'. */
  paper: string | null;
  topicId: string | null;
  topic: string | null;
  batchId: string | null;
  batchName: string | null;
  dueOn: Day;
  overdue: boolean;
  createdAt: Moment;
  closed: boolean;
  people: number;
  done: number;
}

export interface AssignmentDetail {
  assignment: AssignmentLine;
  people: Array<{ id: string; name: string; doneAt: Moment | null; interviewId: string | null; attemptId: string | null; percent: number | null }>;
}

export interface AnnouncementLine {
  id: string;
  title: string;
  body: string;
  batchId: string | null;
  batchName: string | null;
  endsOn: Day | null;
  ended: boolean;
  author: string;
  at: Moment;
  reads: number;
}

export interface LogLine {
  id: string;
  action: string;
  by: string;
  about: string | null;
  /** The student it was about, when there is a page to open. */
  studentId?: string | null;
  institute?: string | null;
  ip?: string;
  detail: Record<string, unknown>;
  at: Moment;
}

export interface LogPage {
  items: LogLine[];
  /** Send it back as `before` for the page after this one. */
  next: string | null;
}

// ---------------------------------------------------------------------------
// The platform
// ---------------------------------------------------------------------------

export type ReviewStatus = 'draft' | 'approved' | 'rejected';

export interface InstituteLine {
  id: string;
  name: string;
  status: 'active' | 'suspended';
  seatLimit: number;
  maxDevices: number;
  dailySessions: number;
  totalSessions: number;
  students: number;
  activeThisWeek: number;
  today: number;
  owner: string | null;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  createdAt: Moment;
}

export interface AdminOverview {
  /** What needs a person now, one sentence each. */
  attention: string[];
  institutes: InstituteLine[];
  questions: { draft: number; approved: number; rejected: number };
  reports: { waiting: number; failed: number };
  interviewsToday: number;
}

export interface PersonLine {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  platformRole: PlatformRole | null;
  disabled: boolean;
  secondFactor: boolean;
  lastSignInAt: Moment | null;
  createdAt: Moment;
  role: Role | null;
  status: MemberStatus | null;
  institute: string | null;
  instituteId: string | null;
  you: boolean;
}

export interface BankView {
  topics: Array<{ id: string; name: string; round: Round; safety: boolean; departments: string[] | null }>;
  questions: Array<{
    id: string; topicId: string; round: Round; level: number; text: string; key: string; source: string; companies: string[]; seenOn: Day | null; status: ReviewStatus; version: number;
    reviewedAt: Moment | null; reviewer: string | null; asked: number; percent: number | null;
  }>;
}

export interface VersionsView<T> {
  versions: Array<{ version: number; data: T; at: Moment; by: string | null }>;
}

export interface LessonLine {
  topicId: string;
  topic: string;
  round: Round;
  safety: boolean;
  status: 'missing' | 'draft' | 'approved' | 'rejected';
  source: string | null;
  version: number;
  updatedAt: Moment | null;
  reviewer: string | null;
  approvedQuestions: number;
}

export interface LessonDetail {
  topicId: string;
  topic: string;
  round: Round;
  safety: boolean;
  lesson: (LessonContent & { status: string; source: string; version: number; updatedAt: Moment }) | null;
  versions: Array<{ version: number; data: unknown; at: Moment; by: string | null }>;
}

export interface HealthView {
  queue: Array<{ kind: string; status: string; count: number; oldest: Moment | null }>;
  failedJobs: Array<{ id: string; kind: string; key: string; error: string | null; attempts: number; at: Moment }>;
  errors: Array<{ id: string; place: string; message: string; count: number; firstAt: Moment; lastAt: Moment; requestId: string | null }>;
  scheduled: Array<{ kind: string; ok: boolean; detail: string; at: Moment }>;
  voice: {
    days: Array<{ day: Day; turns: number; p50: number | null; p95: number | null }>;
    steps: { silence?: number | null; hear?: number | null; think?: number | null; speak?: number | null };
  };
  database: { bytes: number; clips: number; clipBytes: number; kind: string };
  interviewsNow: number;
  services: { model: boolean; speech: boolean; email: boolean };
  server: { startedAt: Moment; memoryMb: number; node: string; role: string };
}

/** One thing the readiness check looked at. fix: something will not work. look: it works, but read this. */
export interface Finding {
  name: string;
  state: 'ok' | 'look' | 'fix';
  detail: string;
}

export interface UsageView {
  from: Day;
  to: Day;
  rupees: number;
  totals: { tokens: number; letters: number; seconds: number };
  parts: { model: number; voice: number; hearing: number };
  days: Array<{ day: Day; rupees: number }>;
  institutes: Array<{ id: string | null; name: string; students: number; interviews: number; practice: number; rupees: number }>;
}

// ---------------------------------------------------------------------------
// Teacher Curriculum, Resources (Ebooks, PDFs, Question Banks) & Custom Tests
// ---------------------------------------------------------------------------

export type ResourceKind = 'ebook' | 'pdf' | 'question_bank' | 'notes' | 'dpp' | 'link';
export type BankSubject = 'physics' | 'maths' | 'chemistry' | 'english' | 'gk' | 'aptitude' | 'maritime' | 'general';

export interface CurriculumTopicRef {
  id: string;
  name: string;
  round: 'technical' | 'core' | 'hr';
  custom?: boolean;
}

export interface CurriculumWeekItem {
  week: number;
  title: string;
  summary: string;
  benchmark: boolean;
  topics: CurriculumTopicRef[];
  customized: boolean;
  updatedAt: Moment | null;
}

export interface ResourceItem {
  id: string;
  kind: ResourceKind;
  subject: BankSubject;
  chapter: string;
  downloadLocked: boolean;
  title: string;
  description: string;
  week: number | null;
  batchId: string | null;
  batchName: string | null;
  url: string | null;
  hasFile: boolean;
  fileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  author: string;
  createdAt: Moment;
  completed?: boolean;
  completedCount?: number;
}

export interface BankQuestionItem {
  id: string;
  subject: BankSubject;
  topic: string;
  level: 1 | 2 | 3;
  text: string;
  options: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  solution: string;
  imageUrl?: string | null;
  author: string;
  createdAt: Moment;
}

export interface TeachCurriculumView {
  weeks: CurriculumWeekItem[];
  resources: ResourceItem[];
  bank: BankQuestionItem[];
  canEditAll: boolean;
}

export interface CustomTestQuestion {
  id: string;
  text: string;
  options: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  solution: string;
  subject?: string;
  topic?: string;
  imageUrl?: string | null;
  sourceId?: string;
}

export interface CustomTestSection {
  subject: string;
  minutes: number;
}

export type CustomTestStatus = 'draft' | 'live' | 'closed';

export interface TeacherTestSummary {
  id: string;
  title: string;
  description: string;
  batchId: string | null;
  batchName: string | null;
  minutes: number;
  wrong: number;
  status: CustomTestStatus;
  dueOn: Day | null;
  proctored?: boolean;
  sections?: CustomTestSection[] | null;
  questionCount: number;
  author: string;
  createdAt: Moment;
  updatedAt: Moment;
  attempts: number;
  submitted: number;
  avgPercent: number | null;
}

export interface TeacherTestDetail {
  test: TeacherTestSummary & { questions: CustomTestQuestion[] };
  attempts: Array<{
    id: string;
    userId: string;
    memberId: string | null;
    name: string;
    startedAt: Moment;
    finishedAt: Moment | null;
    score: number | null;
    percent: number | null;
    rightCount: number;
    wrongCount: number;
    blankCount: number;
    rank?: number | null;
    percentile?: number | null;
    fairPlay?: CbtFairPlay | null;
  }>;
  questionStats: Array<{
    id: string;
    text: string;
    subject: string;
    rightCount: number;
    wrongCount: number;
    blankCount: number;
    accuracy: number | null;
  }>;
}

export interface PoolQuestionItem {
  id: string;
  source: 'cet' | 'institute';
  subject: string;
  topic: string;
  level: number;
  text: string;
  options: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  solution: string;
  imageUrl?: string | null;
}

export interface StudentCustomTest {
  id: string;
  title: string;
  description: string;
  minutes: number;
  wrong: number;
  status: CustomTestStatus;
  dueOn: Day | null;
  proctored?: boolean;
  sections?: CustomTestSection[] | null;
  questionCount: number;
  author: string;
  createdAt: Moment;
  attempt: {
    id: string;
    startedAt: Moment;
    endsAt: Moment;
    finishedAt: Moment | null;
    score: number | null;
    percent: number | null;
    rightCount: number;
    wrongCount: number;
    blankCount: number;
  } | null;
}

export interface StudentCustomTestSession {
  test: {
    id: string;
    title: string;
    description: string;
    minutes: number;
    wrong: number;
    status: CustomTestStatus;
    proctored?: boolean;
    sections?: CustomTestSection[] | null;
    author: string;
  };
  attempt: {
    id: string;
    startedAt: Moment;
    endsAt: Moment;
    finishedAt: Moment | null;
    score: number | null;
    percent: number | null;
    rightCount: number;
    wrongCount: number;
    blankCount: number;
    fairPlay?: CbtFairPlay | null;
  };
  standing?: CohortStanding | null;
  now: Moment;
  questions: Array<{
    n: number;
    id: string;
    text: string;
    options: [string, string, string, string];
    subject?: string;
    topic?: string;
    imageUrl?: string | null;
    given: number | null;
    right?: 0 | 1 | 2 | 3;
    solution?: string;
  }>;
}

// ---------------------------------------------------------------------------
// Psychometric (16PF & Maritime SJT) and 300-Word Essay Prep
// ---------------------------------------------------------------------------

export interface PsychometricAttemptView {
  id: string;
  kind: '16pf' | 'sjt';
  overall: number;
  consistency: number | null;
  desirabilityFlag: boolean;
  summary: string;
  scores: PfResult | SjtResult;
  createdAt: Moment;
}

export interface PsychometricHome {
  attempts: PsychometricAttemptView[];
}

export interface EssayAttemptView {
  id: string;
  company: string | null;
  promptId: string;
  promptTitle: string;
  body: string;
  wordCount: number;
  durationSec: number;
  pasted: boolean;
  score: number;
  breakdown: EssayBreakdown;
  feedback: EssayFeedback;
  modelUsed: string;
  createdAt: Moment;
}

export interface EssayHome {
  prompts: Array<{
    id: string;
    title: string;
    prompt: string;
    category: EssayCategory;
    companies: string[];
    targetMin: number;
    targetMax: number;
    minutes: number;
    hint: string;
  }>;
  attempts: EssayAttemptView[];
}

export interface TeachPrepOverview {
  psychometric: Array<{
    id: string;
    memberId: string | null;
    studentName: string;
    kind: '16pf' | 'sjt';
    overall: number;
    consistency: number | null;
    desirabilityFlag: boolean;
    summary: string;
    createdAt: Moment;
  }>;
  essays: Array<{
    id: string;
    memberId: string | null;
    studentName: string;
    promptTitle: string;
    company: string | null;
    wordCount: number;
    score: number;
    pasted: boolean;
    createdAt: Moment;
  }>;
}

// ---------------------------------------------------------------------------
// Centralized Maritime Sponsorship Drive Calendar & Student Application Tracker
// ---------------------------------------------------------------------------

export interface DriveItem {
  key: string;
  source: 'curated' | 'institute';
  id: string | null;
  companyId: string;
  companyName: string;
  title: string;
  programme: string;
  intake: string;
  cycle: string;
  status: DriveStatus;
  opensOn: Day | null;
  closesOn: Day | null;
  examOn: Day | null;
  eligibility: string;
  stages: string[];
  applyUrl: string | null;
  roomId: string | null;
  paperId: string | null;
  hasPsychometric: boolean;
  hasEssay: boolean;
  note: string;
  author: string | null;
  track: { status: DriveTrackStatus; notes: string; updatedAt: Moment } | null;
}

export interface DrivesView {
  drives: DriveItem[];
}

export interface TeachDrivesView {
  custom: Array<{
    id: string;
    companyId: string;
    title: string;
    intake: string;
    programme: string;
    status: DriveStatus;
    opensOn: Day | null;
    closesOn: Day | null;
    examOn: Day | null;
    eligibility: string;
    applyUrl: string | null;
    notes: string;
    author: string;
    updatedAt: Moment;
  }>;
  drives: DriveItem[];
  funnel: Array<{
    driveKey: string;
    title: string;
    companyName: string;
    interested: number;
    applied: number;
    testDone: number;
    interviewScheduled: number;
    selected: number;
    notSelected: number;
    students: Array<{ memberId: string | null; name: string; status: DriveTrackStatus; notes: string; updatedAt: Moment }>;
  }>;
}
