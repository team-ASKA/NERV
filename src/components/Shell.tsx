/** The frame of every signed-in page. Menus show what a person may use; the server decides. */
import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { BookOpen, BrainCircuit, Building2, Calendar, ChevronDown, ClipboardList, FilePenLine, FileText, HeartPulse, HelpCircle, Home, IndianRupee, LayoutDashboard, LineChart, ListChecks, LogOut, MessageCircleQuestion, Mic, Moon, MoreHorizontal, ScrollText, Settings, SlidersHorizontal, Sun, UserCog, Users, type LucideIcon } from 'lucide-react';
import type { Me } from '../../shared/views';
import { cn } from '../lib/cn';
import { useInstitute } from '../lib/institute';
import { setTheme, useTheme } from '../lib/theme';
import { usePageTitle } from '../lib/usePageTitle';
import { homeOf, useSession } from '../session/SessionContext';
import { Menu } from './ui';

interface Item {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Only this very address, not what is under it. */
  exact?: boolean;
}

const STUDENT: Item[] = [
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/interviews', label: 'Interviews', icon: Mic },
  { to: '/course', label: 'Course', icon: BookOpen },
  { to: '/training', label: 'Training', icon: BrainCircuit },
  { to: '/test', label: 'Written test', icon: FilePenLine },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/progress', label: 'Progress', icon: LineChart },
];
/** At the bottom of a phone. Everything else is one tap further, under More. */
const PHONE: Item[] = [...STUDENT.filter((i) => !['/course', '/reports', '/progress'].includes(i.to)), { to: '/more', label: 'More', icon: MoreHorizontal }];
/** What stands under More, where that is lit. */
const UNDER_MORE = /^\/(more|course|lessons|reports|progress|asked|form|drives|help|settings)(\/|$)/;
const TEACHER_PRIMARY: Item[] = [
  { to: '/teach', label: 'Overview', icon: LayoutDashboard, exact: true },
  { to: '/teach/students', label: 'Students', icon: Users },
  { to: '/teach/batches', label: 'Batches', icon: ListChecks },
  { to: '/teach/work', label: 'Work', icon: ClipboardList },
  { to: '/teach/tests', label: 'Tests', icon: FilePenLine },
  { to: '/teach/asked', label: 'Real interviews', icon: MessageCircleQuestion },
];
const TEACHER_MANAGE: Item[] = [
  { to: '/teach/curriculum', label: 'Curriculum', icon: BookOpen },
  { to: '/teach/drives', label: 'Sponsorship drives', icon: Calendar },
  { to: '/teach/staff', label: 'Staff', icon: UserCog },
  { to: '/teach/institute', label: 'Institute', icon: Building2 },
];
const TEACHER: Item[] = [...TEACHER_PRIMARY, ...TEACHER_MANAGE];
const REVIEW: Item[] = [
  { to: '/admin/questions', label: 'Questions', icon: MessageCircleQuestion },
  { to: '/admin/test-questions', label: 'Test questions', icon: FilePenLine },
  { to: '/admin/lessons', label: 'Lessons', icon: BookOpen },
];
const ADMIN: Item[] = [
  { to: '/admin', label: 'Institutes', icon: Building2, exact: true },
  ...REVIEW,
  { to: '/admin/people', label: 'People', icon: Users },
  { to: '/admin/health', label: 'Health', icon: HeartPulse },
  { to: '/admin/usage', label: 'Usage', icon: IndianRupee },
  { to: '/admin/log', label: 'Log', icon: ScrollText },
];

function menuFor(me: Me | null, path: string): Item[] {
  if (!me) return [];
  if (me.platformAdmin && !path.startsWith('/teach')) return ADMIN;
  if (me.platformAdmin || me.role === 'owner') return TEACHER;
  if (me.role === 'teacher') return TEACHER.filter((i) => i.to !== '/teach/staff');
  if (me.platformRole === 'reviewer') return REVIEW;
  return me.role === 'student' && me.memberStatus !== 'requested' ? STUDENT : [];
}

const WIDTH = { broad: 'max-w-[1320px]', page: 'max-w-[960px]', wide: 'max-w-[1080px]', read: 'max-w-[860px]', narrow: 'max-w-[760px]' };

/** On a phone the staff menu is wider than the screen: bring the page you are on into view. */
const showCurrent = (nav: HTMLElement | null) => {
  const here = nav?.querySelector<HTMLElement>('[aria-current="page"]');
  if (nav && here) nav.scrollLeft = here.offsetLeft - (nav.clientWidth - here.offsetWidth) / 2;
};

export function Shell({ children, width = 'page', title }: { children: ReactNode; width?: keyof typeof WIDTH; title?: string }) {
  const { me, signOut } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { id: viewing, on } = useInstitute();
  const look = useTheme();
  usePageTitle(title);
  const items = menuFor(me, pathname);
  const student = items === STUDENT;
  const teaching = items[0]?.to === '/teach';
  const primaryItems = teaching ? items.filter((i) => TEACHER_PRIMARY.some((p) => p.to === i.to)) : items;
  const manageItems = teaching ? items.filter((i) => TEACHER_MANAGE.some((m) => m.to === i.to)) : [];
  const active = (i: Item) => pathname === i.to || (!i.exact && pathname.startsWith(`${i.to}/`)) || (i.to === '/reports' && pathname.startsWith('/reports')) || (i.to === '/course' && pathname.startsWith('/lessons')) || (i.to === '/reports' && pathname === '/asked') || (i.to === '/training' && pathname === '/practice') || (i.to === '/interviews' && /^\/(rooms|form|drives)/.test(pathname)) || (i.to === '/admin/questions' && pathname === '/admin/reported');
  const activeManage = manageItems.find((i) => active(i)) ?? null;
  const link = (i: Item) => (teaching ? on(i.to) : i.to);
  const initials = (me?.name || me?.email || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="min-h-dvh bg-primary">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-black">Skip to the page</a>
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md print:hidden">
        {/* As wide as most pages of this kind, so the edges line up and the menu never moves. */}
        <div className={cn('mx-auto flex h-14 items-center gap-3 px-4 sm:px-6 lg:gap-4', student || !items.length ? WIDTH.page : teaching ? WIDTH.wide : WIDTH.broad)}>
          <Link to={homeOf(me)} className="inline-flex shrink-0 items-center gap-2 rounded font-montserrat text-[18px] font-bold tracking-[-0.02em] text-white"><img src="/favicon.svg" alt="" width={22} height={22} />NERV</Link>
          <nav className="hidden min-w-0 flex-1 items-center gap-0.5 md:flex" aria-label="Main">
            {primaryItems.map((i) => {
              const isOn = active(i);
              return (
                <Link key={i.to} to={link(i)} aria-current={isOn ? 'page' : undefined} className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[13px] font-medium transition-colors lg:px-2.5 lg:text-[13.5px]', isOn ? 'border border-border bg-primary text-white shadow-sm' : 'border border-transparent text-calm hover:bg-primary/70 hover:text-white')}>
                  <i.icon size={15} strokeWidth={isOn ? 2.1 : 1.75} fill="currentColor" fillOpacity={isOn ? 0.16 : 0} className={cn('hidden lg:block', isOn ? 'text-accent' : 'text-calm-faint')} aria-hidden />
                  {i.label}
                </Link>
              );
            })}
            {manageItems.length > 0 && (
              <Menu
                label="Manage institute"
                align="left"
                button={
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[13px] font-medium transition-colors lg:px-2.5 lg:text-[13.5px]',
                      activeManage ? 'border border-border bg-primary text-white shadow-sm' : 'border border-transparent text-calm hover:bg-primary/70 hover:text-white',
                    )}
                  >
                    <SlidersHorizontal size={14} strokeWidth={activeManage ? 2.1 : 1.75} className={cn('hidden lg:block', activeManage ? 'text-accent' : 'text-calm-faint')} aria-hidden />
                    {activeManage ? activeManage.label : 'Manage'}
                    <ChevronDown size={13} className="text-calm-faint" aria-hidden />
                  </span>
                }
                items={manageItems.map((i) => ({
                  label: i.label,
                  icon: <i.icon size={15} className={active(i) ? 'text-accent' : 'text-calm-faint'} aria-hidden />,
                  onSelect: () => navigate(link(i)),
                }))}
              />
            )}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => setTheme(look === 'light' ? 'dark' : 'light')} aria-label={look === 'light' ? 'Use dark colours' : 'Use light colours'} className="flex h-8 w-8 items-center justify-center rounded-full text-calm hover:bg-white/5 hover:text-white">
              {look === 'light' ? <Moon size={17} aria-hidden /> : <Sun size={17} aria-hidden />}
            </button>
            <Menu
              // The visible letters come first, so that "click AN" works for somebody who steers by voice.
              label={`${initials}, your account`}
              header={me && (
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-white">{me.name || me.email}</p>
                  {me.institute && <p className="truncate text-[12px] text-calm">{me.institute.name}</p>}
                </div>
              )}
              button={<span className="flex h-8 w-8 items-center justify-center rounded-full border border-border-strong bg-surface-raised text-[12px] font-semibold text-white">{initials}</span>}
              items={[
                { label: me?.name ? `Settings for ${me.name.split(' ')[0]}` : 'Settings', icon: <Settings size={16} aria-hidden />, onSelect: () => navigate('/settings') },
                student && { label: 'Help and microphone test', icon: <HelpCircle size={16} aria-hidden />, onSelect: () => navigate('/help') },
                { label: 'Sign out', icon: <LogOut size={16} aria-hidden />, onSelect: () => void signOut() },
              ]}
            />
          </div>
        </div>
        {!student && items.length > 0 && (
          <nav ref={showCurrent} className="flex gap-0.5 overflow-x-auto px-3 pb-2 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden" aria-label="Main">
            {items.map((i) => (
              <Link key={i.to} to={link(i)} aria-current={active(i) ? 'page' : undefined} className={cn('whitespace-nowrap rounded-lg px-3 py-1.5 text-[14px] font-medium', active(i) ? 'bg-white/10 text-white' : 'text-calm')}>{i.label}</Link>
            ))}
          </nav>
        )}
      </header>
      {me?.platformAdmin && teaching && viewing && (
        <p className="border-b border-white/[0.07] bg-surface px-4 py-2 text-center text-[13px] text-calm print:hidden">
          You are looking at this institute as an administrator. Everything you change is logged. <Link to="/admin" className="font-medium text-white underline underline-offset-4">Back to admin</Link>
        </p>
      )}
      <main id="main" tabIndex={-1} className={cn('mx-auto w-full px-4 pt-7 outline-none sm:px-6 sm:pt-9', student ? 'pb-28 md:pb-16' : 'pb-16', WIDTH[width])}>{children}</main>
      {student && (
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-white/10 bg-primary/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden print:hidden" aria-label="Main">
          {PHONE.map((i) => {
            const here = i.to === '/more' ? UNDER_MORE.test(pathname) : i.to === '/interviews' && pathname.startsWith('/form') ? false : active(i);
            return (
            <Link key={i.to} to={i.to} aria-current={here ? (pathname === i.to ? 'page' : 'true') : undefined} className={cn('flex flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] font-medium', here ? 'text-white' : 'text-calm-faint')}>
              <i.icon size={20} strokeWidth={here ? 2.2 : 1.8} aria-hidden />
              {i.label}
            </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

