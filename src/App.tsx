import { Suspense, useEffect, useLayoutEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigationType } from 'react-router';
import { ConfirmProvider, ToastProvider } from './components/ui';
import { Shell } from './components/Shell';
import { AdminOnly, Home, Learner, SignedIn, StaffOnly } from './components/guards';
import { Loading } from './components/parts';
import { fetchAhead, page } from './lib/page';
import { dress } from './lib/theme';
import { SessionProvider, useSession } from './session/SessionContext';

const Landing = page(() => import('./pages/Landing'));
const Login = page(() => import('./pages/door/Login'));
const Forgot = page(() => import('./pages/door/Forgot'));
const Reset = page(() => import('./pages/door/Reset'));
const Join = page(() => import('./pages/door/Join'));
const JoinClass = page(() => import('./pages/door/JoinClass'));
const Privacy = page(() => import('./pages/Privacy'));
const Settings = page(() => import('./pages/Settings'));
const NotFound = page(() => import('./pages/NotFound'));

const StudentHome = page(() => import('./pages/student/Home'));
const Course = page(() => import('./pages/student/Course'));
const Lesson = page(() => import('./pages/student/Lesson'));
const Training = page(() => import('./pages/student/Training'));
const Practice = page(() => import('./pages/student/Practice'));
const Reports = page(() => import('./pages/student/Reports'));
const Report = page(() => import('./pages/student/Report'));
const Progress = page(() => import('./pages/student/Progress'));
const Interviews = page(() => import('./pages/student/Interviews'));
const CompanyRoom = page(() => import('./pages/student/CompanyRoom'));
const More = page(() => import('./pages/student/More'));
const Help = page(() => import('./pages/student/Help'));
const Form = page(() => import('./pages/student/Form'));
const Asked = page(() => import('./pages/student/Asked'));
const TestHome = page(() => import('./pages/test/Home'));
const TestTopic = page(() => import('./pages/test/Topic'));
const Sit = page(() => import('./pages/test/Sit'));
const CustomSit = page(() => import('./pages/test/CustomSit'));
const Psychometric = page(() => import('./pages/test/Psychometric'));
const Essay = page(() => import('./pages/test/Essay'));
const Drives = page(() => import('./pages/student/Drives'));
const Interview = page(() => import('./pages/interview/Interview'));

const Overview = page(() => import('./pages/teach/Overview'));
const Students = page(() => import('./pages/teach/Students'));
const Student = page(() => import('./pages/teach/Student'));
const TeachReport = page(() => import('./pages/teach/Report'));
const Batches = page(() => import('./pages/teach/Batches'));
const Batch = page(() => import('./pages/teach/Batch'));
const TeachCurriculum = page(() => import('./pages/teach/Curriculum'));
const Work = page(() => import('./pages/teach/Work'));
const Staff = page(() => import('./pages/teach/Staff'));
const TeachAsked = page(() => import('./pages/teach/Asked'));
const TeachDrives = page(() => import('./pages/teach/Drives'));
const Tests = page(() => import('./pages/teach/Tests'));
const CustomTestDetail = page(() => import('./pages/teach/CustomTestDetail'));
const TestReport = page(() => import('./pages/teach/TestReport'));
const Institute = page(() => import('./pages/teach/Institute'));

const Institutes = page(() => import('./pages/admin/Institutes'));
const Questions = page(() => import('./pages/admin/Questions'));
const TestQuestions = page(() => import('./pages/admin/TestQuestions'));
const Lessons = page(() => import('./pages/admin/Lessons'));
const Reported = page(() => import('./pages/admin/Reported'));
const People = page(() => import('./pages/admin/People'));
const Health = page(() => import('./pages/admin/Health'));
const Usage = page(() => import('./pages/admin/Usage'));
const Log = page(() => import('./pages/admin/Log'));

const STUDENT = [Course, Lesson, Training, Practice, Reports, Report, Progress, Interviews, Interview, CompanyRoom, Form, Asked, Drives, TestHome, TestTopic, Sit, Psychometric, Essay, More, Help];
const STAFF = [Students, Student, TeachReport, Batches, Batch, Work, Tests, TestReport, TeachDrives];
const ADMIN = [Questions, TestQuestions, Lessons, People, Health];

/** What they will most likely open next is fetched once the page they are waiting for is there. */
function Ahead() {
  const { me } = useSession();
  const next = me?.platformAdmin ? ADMIN : me?.role === 'student' ? STUDENT : me?.role ? STAFF : null;
  useEffect(() => {
    if (!next) return;
    const t = setTimeout(() => fetchAhead(next), 2_000);
    return () => clearTimeout(t);
  }, [next]);
  return null;
}

/** A new page starts at its top, and the keyboard starts there too. Going back does not. */
function Moves() {
  const { pathname } = useLocation();
  const how = useNavigationType();
  const last = useRef(pathname);
  useLayoutEffect(() => dress(pathname), [pathname]);
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    if (how === 'POP') return;
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [pathname, how]);
  return null;
}

const Outside = () => <Suspense fallback={<div className="min-h-dvh" />}><Outlet /></Suspense>;
/** The frame stays where it is while a page's code arrives. */
const Inside = () => <SignedIn><Ahead /><Suspense fallback={<Shell><Loading /></Shell>}><Outlet /></Suspense></SignedIn>;

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <SessionProvider>
          <ConfirmProvider>
            <Moves />
            <Routes>
              <Route element={<Outside />}>
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<Login />} />
                <Route path="/forgot" element={<Forgot />} />
                <Route path="/reset" element={<Reset />} />
                <Route path="/join" element={<Join />} />
                <Route path="/class" element={<JoinClass />} />
                <Route path="/privacy" element={<Privacy />} />
                <Route path="*" element={<NotFound />} />
              </Route>

              <Route element={<Inside />}>
                <Route path="/settings" element={<Settings />} />
                {/* Reports stay readable when practising is not allowed. */}
                <Route path="/reports" element={<Home student={<Reports />} />} />
                <Route path="/reports/:id" element={<Home student={<Report />} />} />
                <Route path="/test/:id" element={<Home student={<Sit />} />} />
                <Route path="/progress" element={<Home student={<Progress />} />} />
                <Route path="/more" element={<Home student={<More />} />} />
                <Route path="/help" element={<Home student={<Help />} />} />
                <Route path="/dashboard" element={<Home student={<Learner><StudentHome /></Learner>} />} />
                <Route element={<Learner><Outlet /></Learner>}>
                  <Route path="/course" element={<Course />} />
                  <Route path="/lessons/:topicId" element={<Lesson />} />
                  <Route path="/training" element={<Training />} />
                  <Route path="/practice" element={<Practice />} />
                  <Route path="/test" element={<TestHome />} />
                  <Route path="/test/topics/:id" element={<TestTopic />} />
                  <Route path="/test/custom/:id" element={<CustomSit />} />
                  <Route path="/test/psychometric" element={<Psychometric />} />
                  <Route path="/test/essay" element={<Essay />} />
                  <Route path="/drives" element={<Drives />} />
                  <Route path="/interviews" element={<Interviews />} />
                  <Route path="/rooms" element={<Navigate to="/interviews#companies" replace />} />
                  <Route path="/rooms/:id" element={<CompanyRoom />} />
                  <Route path="/form" element={<Form />} />
                  <Route path="/asked" element={<Asked />} />
                  <Route path="/interviews/:id" element={<Interview />} />
                </Route>
                <Route element={<StaffOnly><Outlet /></StaffOnly>}>
                  <Route path="/teach" element={<Overview />} />
                  <Route path="/teach/students" element={<Students />} />
                  <Route path="/teach/students/:id" element={<Student />} />
                  <Route path="/teach/reports/:id" element={<TeachReport />} />
                  <Route path="/teach/batches" element={<Batches />} />
                  <Route path="/teach/batches/:id" element={<Batch />} />
                  <Route path="/teach/curriculum" element={<TeachCurriculum />} />
                  <Route path="/teach/work" element={<Work />} />
                  <Route path="/teach/tests" element={<Tests />} />
                  <Route path="/teach/tests/custom/:id" element={<CustomTestDetail />} />
                  <Route path="/teach/tests/:id" element={<TestReport />} />
                  <Route path="/teach/asked" element={<TeachAsked />} />
                  <Route path="/teach/drives" element={<TeachDrives />} />
                  <Route path="/teach/staff" element={<Staff />} />
                  <Route path="/teach/institute" element={<Institute />} />
                </Route>
                <Route element={<AdminOnly reviewer><Outlet /></AdminOnly>}>
                  <Route path="/admin/questions" element={<Questions />} />
                  <Route path="/admin/test-questions" element={<TestQuestions />} />
                  <Route path="/admin/reported" element={<Reported />} />
                  <Route path="/admin/lessons" element={<Lessons />} />
                </Route>
                <Route element={<AdminOnly><Outlet /></AdminOnly>}>
                  <Route path="/admin" element={<Institutes />} />
                  <Route path="/admin/people" element={<People />} />
                  <Route path="/admin/health" element={<Health />} />
                  <Route path="/admin/usage" element={<Usage />} />
                  <Route path="/admin/log" element={<Log />} />
                </Route>
                <Route path="/teach/*" element={<Navigate to="/teach" replace />} />
                <Route path="/admin/*" element={<Navigate to="/admin" replace />} />
              </Route>
            </Routes>
          </ConfirmProvider>
        </SessionProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
