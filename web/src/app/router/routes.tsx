import { Link, type RouteObject } from 'react-router-dom';
import { ProtectedRoute } from '@/features/auth/protected-route';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';
import { RouteError } from '@/components/layout/route-error';
import { InvitationAcceptancePage } from '@/features/workspaces/workspace-onboarding';

export const routes: RouteObject[] = [
  {
    path: '/login',
    errorElement: <RouteError />,
    HydrateFallback: LoadingScreen,
    lazy: async () => ({ Component: (await import('@/features/auth/login-page')).LoginPage }),
  },
  {
    path: '/register',
    errorElement: <RouteError />,
    HydrateFallback: LoadingScreen,
    lazy: async () => ({ Component: (await import('@/features/auth/login-page')).RegisterPage }),
  },
  {
    element: <ProtectedRoute />,
    errorElement: <RouteError />,
    HydrateFallback: LoadingScreen,
    children: [
      {
        lazy: async () => ({ Component: (await import('@/components/layout/app-shell')).AppShell }),
        children: [
          {
            path: '/ai',
            lazy: async () => ({ Component: (await import('@/features/ai/ai-page')).AIPage }),
          },
          {
            path: '/projects',
            lazy: async () => ({
              Component: (await import('@/features/projects/projects-page')).ProjectsPage,
            }),
          },
          {
            path: '/projects/:projectId',
            lazy: async () => ({
              Component: (await import('@/features/projects/project-detail-page'))
                .ProjectDetailPage,
            }),
          },
          {
            index: true,
            lazy: async () => ({
              Component: (await import('@/features/dashboard/dashboard-page')).DashboardPage,
            }),
          },
          {
            path: '/tasks',
            lazy: async () => ({
              Component: (await import('@/features/tasks/tasks-page')).TasksPage,
            }),
          },
          {
            path: '/notifications',
            lazy: async () => ({
              Component: (await import('@/features/notifications/notification-centre'))
                .NotificationCentre,
            }),
          },
          {
            path: '/calendar',
            lazy: async () => ({
              Component: (await import('@/features/tasks/tasks-page')).CalendarPage,
            }),
          },
          {
            path: '/board',
            lazy: async () => ({
              Component: (await import('@/features/tasks/tasks-page')).BoardPage,
            }),
          },
          {
            path: '/invitations/accept',
            element: <InvitationAcceptancePage />,
          },
          {
            path: '/settings/workspace',
            lazy: async () => ({
              Component: (await import('@/features/workspaces/workspace-settings-page'))
                .WorkspaceSettingsPage,
            }),
          },
        ],
      },
    ],
  },
  {
    path: '*',
    element: (
      <main className="flex min-h-svh flex-col items-center justify-center gap-5">
        <h1 className="text-2xl font-semibold">That page isn’t here</h1>
        <Button asChild>
          <Link to="/">Back to overview</Link>
        </Button>
      </main>
    ),
  },
];
