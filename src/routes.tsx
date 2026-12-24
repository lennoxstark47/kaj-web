import { Navigate, type RouteObject } from 'react-router';
import { AppLayout } from './layout/app-layout';
import { RequireSession } from './layout/require-session';
import { AcceptInvitation } from './pages/accept-invitation';
import { AllProjects } from './pages/all-projects';
import { ForgotPassword } from './pages/forgot-password';
import { Members } from './pages/members';
import { NotFound } from './pages/not-found';
import { People } from './pages/people';
import { ProjectHome, ProjectLayout } from './pages/project';
import { ResetPassword } from './pages/reset-password';
import { SignIn } from './pages/sign-in';
import { Start } from './pages/start';

export const routes: RouteObject[] = [
  { path: '/sign-in', element: <SignIn /> },
  { path: '/forgot-password', element: <ForgotPassword /> },
  { path: '/reset-password', element: <ResetPassword /> },
  { path: '/invite', element: <AcceptInvitation /> },
  {
    element: <RequireSession />,
    children: [
      { path: '/', element: <Start /> },
      {
        path: '/w/:workspace',
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to="projects" replace /> },
          { path: 'projects', element: <AllProjects /> },
          { path: 'settings', element: <Navigate to="people" replace /> },
          { path: 'settings/people', element: <People /> },
          {
            path: ':key',
            element: <ProjectLayout />,
            children: [
              { index: true, element: <ProjectHome /> },
              { path: 'settings', element: <Navigate to="members" replace /> },
              { path: 'settings/members', element: <Members /> },
            ],
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFound /> },
];
