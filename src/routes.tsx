import { Navigate, type RouteObject } from 'react-router';
import { AppLayout } from './layout/app-layout';
import { RequireSession } from './layout/require-session';
import { AcceptInvitation } from './pages/accept-invitation';
import { AllProjects } from './pages/all-projects';
import { ActivityPage } from './pages/activity/index';
import { BacklogPage } from './pages/backlog/index';
import { BoardPage } from './pages/board/index';
import { BoardSettings } from './pages/board-settings';
import { ClaudeConnection } from './pages/claude-connection';
import { DraftPage } from './pages/drafts/index';
import { ForgotPassword } from './pages/forgot-password';
import { AiSettingsPage } from './pages/ai/index';
import { GithubSettings } from './pages/github/index';
import { GithubCallback, GithubInstalled } from './pages/github/return';
import { ImportPage } from './pages/moves/import';
import { Home } from './pages/home';
import { IssuePage } from './pages/issue/index';
import { AllIssues, IssuesPage, MyIssues } from './pages/issues/index';
import { MailSettingsPage } from './pages/mail';
import { Members } from './pages/members';
import { NotFound } from './pages/not-found';
import { People } from './pages/people';
import { ProjectLayout } from './pages/project';
import { ResetPassword } from './pages/reset-password';
import { SignIn } from './pages/sign-in';
import { EditRulePage } from './pages/rules/edit';
import { ReadyMadePage, RulesPage } from './pages/rules/index';
import { RulePage } from './pages/rules/log';
import { ReportsPage } from './pages/reports/index';
import { Start } from './pages/start';
import { TimeSettings } from './pages/time-settings';
import { Approvals } from './pages/time/approvals';
import { TimePage } from './pages/time/index';
import { WorkflowPage } from './pages/workflow/index';

export const routes: RouteObject[] = [
  { path: '/sign-in', element: <SignIn /> },
  { path: '/forgot-password', element: <ForgotPassword /> },
  { path: '/reset-password', element: <ResetPassword /> },
  { path: '/invite', element: <AcceptInvitation /> },
  {
    element: <RequireSession />,
    children: [
      { path: '/', element: <Start /> },
      { path: '/github/installed', element: <GithubInstalled /> },
      { path: '/github/callback', element: <GithubCallback /> },
      {
        path: '/w/:workspace',
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to="home" replace /> },
          // Only in small letters, because a project's key can be HOME or ISSUES.
          { path: 'home', caseSensitive: true, element: <Home /> },
          { path: 'my-issues', element: <MyIssues /> },
          { path: 'issues', caseSensitive: true, element: <AllIssues /> },
          { path: 'projects', caseSensitive: true, element: <AllProjects /> },
          { path: 'projects/drafts/:draft', caseSensitive: true, element: <DraftPage /> },
          { path: 'projects/import', caseSensitive: true, element: <ImportPage /> },
          { path: 'projects/import/:import', caseSensitive: true, element: <ImportPage /> },
          { path: 'claude', caseSensitive: true, element: <ClaudeConnection /> },
          { path: 'settings', caseSensitive: true, element: <Navigate to="people" replace /> },
          { path: 'settings/people', caseSensitive: true, element: <People /> },
          { path: 'settings/github', caseSensitive: true, element: <GithubSettings /> },
          { path: 'settings/email', caseSensitive: true, element: <MailSettingsPage /> },
          { path: 'settings/ai', caseSensitive: true, element: <AiSettingsPage /> },
          {
            path: ':key',
            element: <ProjectLayout />,
            children: [
              { index: true, element: <Navigate to="board" replace /> },
              { path: 'board', element: <BoardPage /> },
              { path: 'backlog', element: <BacklogPage /> },
              { path: 'issues', element: <IssuesPage /> },
              { path: 'time', element: <TimePage /> },
              { path: 'time/approvals', element: <Approvals /> },
              { path: 'reports', element: <ReportsPage /> },
              { path: 'activity', element: <ActivityPage /> },
              { path: 'settings', element: <Navigate to="members" replace /> },
              { path: 'settings/members', element: <Members /> },
              { path: 'settings/board', element: <BoardSettings /> },
              { path: 'settings/workflow', element: <WorkflowPage /> },
              { path: 'settings/rules', element: <RulesPage /> },
              { path: 'settings/rules/new', element: <EditRulePage /> },
              { path: 'settings/rules/ready-made', element: <ReadyMadePage /> },
              { path: 'settings/rules/:rule', element: <RulePage /> },
              { path: 'settings/rules/:rule/edit', element: <EditRulePage /> },
              { path: 'settings/time', element: <TimeSettings /> },
            ],
          },
          { path: ':key/issues/:issue', element: <IssuePage /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFound /> },
];
