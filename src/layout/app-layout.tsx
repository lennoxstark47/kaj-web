import { createContext, useContext, useState } from 'react';
import { Link, Outlet, useOutletContext } from 'react-router';
import { ApiError } from '../api/client';
import { useWorkspace } from '../api/queries';
import { LoadProblem, PageNote } from '../components/notes';
import { PreviewProvider } from '../components/preview';
import { CreateIssue, type IssueStart } from '../pages/create-issue';
import { CreateProject } from '../pages/create-project';
import { Sidebar } from './sidebar';
import { TopBar } from './top-bar';

type LayoutContext = { createProject: () => void };
export const useLayout = () => useOutletContext<LayoutContext>();

const CreateIssueContext = createContext<(start?: IssueStart) => void>(() => undefined);
/** Opens the Create issue dialog, with some fields already filled in. */
export const useCreateIssueDialog = () => useContext(CreateIssueContext);

const remembered = 'kaj-sidebar';
const startsOpen = () => {
  if (window.innerWidth < 768) return false;
  return localStorage.getItem(remembered) !== 'closed';
};

export function AppLayout() {
  const workspace = useWorkspace();
  const [sidebarOpen, setSidebarOpen] = useState(startsOpen);
  const [creating, setCreating] = useState(false);
  const [newIssue, setNewIssue] = useState<IssueStart | null>(null);
  const [createIssue] = useState(
    () =>
      (start: IssueStart = {}) =>
        setNewIssue(start),
  );
  const toggle = () => {
    localStorage.setItem(remembered, sidebarOpen ? 'closed' : 'open');
    setSidebarOpen(!sidebarOpen);
  };
  const createProject = () => setCreating(true);

  if (workspace.error && !workspace.data) {
    return workspace.error instanceof ApiError && workspace.error.status === 404 ? (
      <PageNote
        title="This workspace isn't available"
        action={
          <Link to="/" className="rounded-4 text-body-md-strong text-brand-600 hover:underline">
            Go to your workspaces
          </Link>
        }
      >
        It doesn't exist, or you don't have access to it.
      </PageNote>
    ) : (
      <LoadProblem error={workspace.error} retry={() => void workspace.refetch()} />
    );
  }
  if (!workspace.data) return null;

  return (
    <PreviewProvider>
      <CreateIssueContext value={createIssue}>
        <div className="flex h-full flex-col">
          <a
            href="#main"
            className="sr-only z-50 rounded-6 bg-bg-raised text-body-md-strong focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:px-3 focus:py-2"
          >
            Skip to content
          </a>
          <TopBar workspace={workspace.data} sidebarOpen={sidebarOpen} onToggleSidebar={toggle} />
          <div className="flex min-h-0 flex-1">
            {sidebarOpen && <Sidebar workspace={workspace.data} onCreateProject={createProject} />}
            <main
              id="main"
              tabIndex={-1}
              data-scroll
              // relative keeps text for screen readers in here. Outside, it makes the page itself scroll.
              className="relative min-w-0 flex-1 overflow-y-auto focus-visible:shadow-none"
            >
              <Outlet context={{ createProject } satisfies LayoutContext} />
            </main>
          </div>
          {creating && <CreateProject onClose={() => setCreating(false)} />}
          {newIssue && <CreateIssue start={newIssue} onClose={() => setNewIssue(null)} />}
        </div>
      </CreateIssueContext>
    </PreviewProvider>
  );
}
