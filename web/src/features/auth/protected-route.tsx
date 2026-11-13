import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './auth-context';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';
import { WorkspaceOnboarding } from '@/features/workspaces/workspace-onboarding';

export function ProtectedRoute() {
  const auth = useAuth();
  const workspaces = useWorkspace();
  const location = useLocation();
  if (!auth.session) return <Navigate to="/login" state={{ from: location }} replace />;
  if (workspaces.loading) return <LoadingScreen />;
  if (workspaces.error)
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-4">
        <h1>Workspaces could not be loaded</h1>
        <p role="alert">{workspaces.error.message}</p>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </main>
    );
  if (!workspaces.workspace)
    return location.pathname === '/invitations/accept' ? (
      <Outlet />
    ) : (
      <>
        <WorkspaceOnboarding />
        <div className="fixed right-5 top-5">
          <Button variant="outline" onClick={() => void auth.logout()}>
            Sign out
          </Button>
        </div>
      </>
    );
  return <Outlet />;
}
