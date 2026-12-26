import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import { Callout } from './components/ui';
import { useStore } from './lib/store';
import BackupPage from './pages/BackupPage';
import BriefsPage from './pages/BriefsPage';
import Dashboard from './pages/Dashboard';
import DomainPage from './pages/DomainPage';
import ExamReviewPage from './pages/ExamReviewPage';
import ExamRunPage from './pages/ExamRunPage';
import ExamSetupPage from './pages/ExamSetupPage';
import LabPage from './pages/LabPage';
import LabsPage from './pages/LabsPage';
import PbqPage from './pages/PbqPage';
import PbqsPage from './pages/PbqsPage';
import ProjectPage from './pages/ProjectPage';
import ProjectsPage from './pages/ProjectsPage';

function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-md p-6 text-center">
      <p className="font-mono text-sm text-accent">404</p>
      <h1 className="mt-1 text-xl font-semibold text-white">That page does not exist</h1>
      <Link to="/" className="btn-primary mt-4">
        Back to the dashboard
      </Link>
    </div>
  );
}

export default function App() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { persisted, recovered, summary } = useStore();

  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="min-h-full lg:pl-[288px]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-ink-950">
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[288px] border-r border-ink-700 bg-ink-900 lg:block">
        <Sidebar />
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-ink-700 bg-ink-900/95 px-4 backdrop-blur lg:hidden">
        <Link to="/" className="text-[15px] font-semibold text-white">
          SecPlus Lab
        </Link>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-gray-300">
            ready <span className="text-accent">{summary.readiness}%</span> · labs {summary.labsDone}/{summary.labsTotal}
          </span>
          <button type="button" className="flex h-11 w-11 items-center justify-center rounded-lg border border-ink-600 text-gray-100" onClick={() => setOpen(true)} aria-label="Open menu and progress">
            <Menu size={20} />
          </button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} aria-label="Close menu" />
          <div className="absolute inset-y-0 left-0 w-[300px] max-w-[88vw] border-r border-ink-700 bg-ink-900">
            <button type="button" className="absolute right-2 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-lg text-gray-300" onClick={() => setOpen(false)} aria-label="Close menu">
              <X size={20} />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <main id="main" className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {(!persisted || recovered) && (
          <div className="mb-5">
            <Callout tone="warn" title={recovered ? 'Saved progress could not be read' : 'Progress is not being saved'}>
              {recovered
                ? 'The data stored in this browser was damaged, so a fresh profile was started. If you have a backup file, restore it on the Backup page.'
                : 'This browser is blocking or has filled its local storage (private windows often do). Your work will be lost when the tab closes: export a backup from the Backup page.'}
            </Callout>
          </div>
        )}
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/domains/:id" element={<DomainPage />} />
          <Route path="/labs" element={<LabsPage />} />
          <Route path="/labs/:id" element={<LabPage />} />
          <Route path="/pbqs" element={<PbqsPage />} />
          <Route path="/pbqs/:id" element={<PbqPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/exam" element={<ExamSetupPage />} />
          <Route path="/exam/run" element={<ExamRunPage />} />
          <Route path="/exam/review" element={<ExamReviewPage />} />
          <Route path="/briefs" element={<BriefsPage />} />
          <Route path="/backup" element={<BackupPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </div>
  );
}
