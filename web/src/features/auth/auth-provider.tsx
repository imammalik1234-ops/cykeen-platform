import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type Credentials } from '@/lib/api/client';
import { AuthContext, sessionKey } from './auth-context';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [expired, setExpired] = useState(false);
  const query = useQuery({
    queryKey: sessionKey,
    queryFn: async ({ signal }) => {
      try {
        return await api.restore(signal);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const invalidate = () => {
      api.setCsrf('');
      api.setWorkspace(null);
      void queryClient.cancelQueries();
      queryClient.removeQueries({
        predicate: (item) => item.queryKey[0] !== 'auth' || item.queryKey[1] !== 'session',
      });
      queryClient.getMutationCache().clear();
      queryClient.setQueryData(sessionKey, null);
      setExpired(true);
    };
    window.addEventListener('cykeen:session-expired', invalidate);
    return () => window.removeEventListener('cykeen:session-expired', invalidate);
  }, [queryClient]);

  useEffect(() => {
    api.setCsrf(query.data?.csrf_token || '');
  }, [query.data]);
  useEffect(() => {
    if (query.data === null)
      queryClient.removeQueries({
        predicate: (item) => item.queryKey[0] !== 'auth' || item.queryKey[1] !== 'session',
      });
  }, [query.data, queryClient]);

  async function login(credentials: Credentials) {
    await queryClient.cancelQueries();
    const session = await api.login(credentials);
    queryClient.removeQueries({
      predicate: (item) => item.queryKey[0] !== 'auth' || item.queryKey[1] !== 'session',
    });
    queryClient.getMutationCache().clear();
    api.setCsrf(session.csrf_token);
    queryClient.setQueryData(sessionKey, session);
    setExpired(false);
  }
  async function logout() {
    try {
      await api.logout();
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    await queryClient.cancelQueries();
    api.setCsrf('');
    api.setWorkspace(null);
    queryClient.removeQueries({
      predicate: (item) => item.queryKey[0] !== 'auth' || item.queryKey[1] !== 'session',
    });
    queryClient.getMutationCache().clear();
    queryClient.setQueryData(sessionKey, null);
    setExpired(false);
  }

  if (query.isPending) return <LoadingScreen />;
  if (query.isError)
    return (
      <main className="flex min-h-svh items-center justify-center px-6">
        <div className="max-w-sm space-y-4 text-center">
          <h1 className="text-xl font-semibold">We couldn’t restore your session</h1>
          <p role="alert" className="text-sm text-muted-foreground">
            {query.error.message}
          </p>
          <Button onClick={() => void query.refetch()}>Try again</Button>
        </div>
      </main>
    );
  return (
    <AuthContext value={{ session: query.data, login, logout, expired }}>{children}</AuthContext>
  );
}
