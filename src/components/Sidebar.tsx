import { BookOpenCheck, ClipboardList, Flame, FlaskConical, HardDriveDownload, LayoutDashboard, Puzzle, Timer, Wrench } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { domains } from '../data/domains';
import { useStore } from '../lib/store';
import { Bar, Ring } from './ui';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/labs', label: 'Hands-on labs', icon: FlaskConical },
  { to: '/pbqs', label: 'PBQs', icon: Puzzle },
  { to: '/projects', label: 'Portfolio projects', icon: Wrench },
  { to: '/exam', label: 'Quiz and exam simulator', icon: Timer },
  { to: '/briefs', label: 'Concept briefs', icon: BookOpenCheck },
  { to: '/backup', label: 'Backup and restore', icon: HardDriveDownload },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-[40px] items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors ${isActive ? 'bg-ink-800 font-semibold text-white shadow-[inset_2px_0_0_#10B981]' : 'text-gray-300 hover:bg-ink-800/60 hover:text-white'}`;

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { stats, summary, streak } = useStore();
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-5">
        <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden>
          <rect width="32" height="32" rx="7" fill="#111827" stroke="#263041" />
          <path d="M16 5l9 3.5v7c0 5.6-3.7 9.7-9 11.5-5.3-1.8-9-5.9-9-11.5v-7z" fill="none" stroke="#10B981" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M11.5 16l3.2 3.2 5.8-6.4" fill="none" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div>
          <p className="text-[15px] font-semibold leading-tight text-white">SecPlus Lab</p>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400">SY0-701 · hands-on</p>
        </div>
      </div>

      <nav className="space-y-0.5 px-2" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={linkClass} onClick={onNavigate}>
            <n.icon size={16} aria-hidden className="shrink-0" />
            {n.label}
          </NavLink>
        ))}
      </nav>

      <section className="mx-2 mt-4 rounded-xl border border-ink-700 bg-ink-950/60 p-3" aria-label="Your progress">
        <div className="flex items-center gap-3">
          <Ring value={summary.readiness} size={84} label="Exam readiness" sub="ready" />
          <div className="min-w-0 text-sm">
            <p className="label">Exam readiness</p>
            <p className="mt-1 text-xs leading-snug text-gray-400">{summary.bestExamScaled ? `Best recent exam: ${summary.bestExamScaled}/900` : 'Take a timed exam to sharpen this estimate.'}</p>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-ink-900 px-1 py-2">
            <dd className="font-mono text-base font-semibold text-white">
              {summary.labsDone}
              <span className="text-xs text-gray-500">/{summary.labsTotal}</span>
            </dd>
            <dt className="text-[10px] uppercase tracking-wide text-gray-400">Labs done</dt>
          </div>
          <div className="rounded-lg bg-ink-900 px-1 py-2">
            <dd className="font-mono text-base font-semibold text-white">
              {summary.projectsDone}
              <span className="text-xs text-gray-500">/{summary.projectsTotal}</span>
            </dd>
            <dt className="text-[10px] uppercase tracking-wide text-gray-400">Projects</dt>
          </div>
          <div className="rounded-lg bg-ink-900 px-1 py-2">
            <dd className="font-mono text-base font-semibold text-white">
              {summary.pbqsPassed}
              <span className="text-xs text-gray-500">/{summary.pbqsTotal}</span>
            </dd>
            <dt className="text-[10px] uppercase tracking-wide text-gray-400">PBQs</dt>
          </div>
        </dl>

        <p className="label mb-2 mt-4">Domain mastery</p>
        <ul className="space-y-2.5">
          {domains.map((d) => (
            <li key={d.id}>
              <NavLink to={`/domains/${d.id}`} onClick={onNavigate} className={({ isActive }) => `block rounded-md px-1 py-0.5 ${isActive ? 'bg-ink-800' : 'hover:bg-ink-800/60'}`}>
                <span className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="truncate text-gray-200">
                    <span className="font-mono text-accent">{d.id}</span> {d.short} <span className="text-gray-500">· {d.weight}%</span>
                  </span>
                  <span className="font-mono text-gray-100">{stats[d.id].mastery}%</span>
                </span>
                <Bar value={stats[d.id].mastery} className="mt-1" />
              </NavLink>
            </li>
          ))}
        </ul>

        <p className="mt-4 flex items-center gap-1.5 text-xs text-gray-300">
          <Flame size={14} className={streak > 0 ? 'text-accent' : 'text-gray-500'} aria-hidden />
          {streak > 0 ? `${streak}-day study streak` : 'No streak yet: finish one activity today'}
        </p>
      </section>

      <p className="mt-auto flex items-center gap-1.5 px-4 py-4 text-[11px] leading-snug text-gray-500">
        <ClipboardList size={13} aria-hidden /> Progress is stored only in this browser.
      </p>
    </div>
  );
}
