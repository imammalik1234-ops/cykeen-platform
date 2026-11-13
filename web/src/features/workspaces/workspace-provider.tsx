import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Workspace } from '@/lib/api/client';
import { useAuth } from '@/features/auth/auth-context';
import { WorkspaceContext } from './workspace-context';

const emptyWorkspaces: Workspace[] = [];

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const client = useQueryClient();
  const [selection, setSelection] = useState<{
    userId: number | undefined;
    id: number | null;
    pending: boolean;
  }>({ userId, id: null, pending: false });
  const sequence = useRef(0);
  const accessCheckInFlight = useRef(false);
  const lastAccessCheck = useRef<{ id: number; at: number } | null>(null);
  const previousUserId = useRef<number | undefined>(userId);
  const previousWorkspaceId = useRef<number | null>(null);
  const query = useQuery({
    queryKey: ['auth', 'workspaces', userId],
    queryFn: ({ signal }) => api.workspaces(signal),
    enabled: userId !== undefined,
    staleTime: 60_000,
    retry: false,
  });
  const workspaces = query.data || emptyWorkspaces;
  const workspacesRef = useRef(workspaces);
  useEffect(() => {
    workspacesRef.current = workspaces;
  }, [workspaces]);
  const savedId =
    userId === undefined ? null : Number(window.localStorage.getItem(`cykeen:workspace:${userId}`));
  const selected = selection.userId === userId ? selection : null;
  const defaultWorkspace = workspaces.find((item) => item.id === savedId) || workspaces[0] || null;
  const workspace = selected?.pending
    ? null
    : workspaces.find((item) => item.id === selected?.id) || defaultWorkspace;

  useLayoutEffect(() => {
    api.setWorkspace(workspace?.id ?? null);
  }, [workspace?.id]);

  useEffect(() => {
    const previousId = previousUserId.current;
    if (previousId === userId) return;
    previousUserId.current = userId;
    api.setWorkspace(null);
    if (previousId !== undefined) {
      void client.cancelQueries({ queryKey: ['tenant'] });
      client.removeQueries({ queryKey: ['tenant'] });
      client.removeQueries({ queryKey: ['auth', 'workspaces', previousId] });
      window.localStorage.removeItem(`cykeen:workspace:${previousId}`);
    }
  }, [client, userId]);

  useEffect(() => {
    const previousId = previousWorkspaceId.current;
    previousWorkspaceId.current = workspace?.id ?? null;
    if (previousId !== null && previousId !== workspace?.id) {
      void client.cancelQueries({ queryKey: ['tenant', previousId] });
      client.removeQueries({ queryKey: ['tenant', previousId] });
    }
  }, [client, workspace?.id]);

  const selectWorkspace = useCallback(
    async (id: number) => {
      if (
        !workspacesRef.current.some((item) => item.id === id) ||
        id === workspace?.id ||
        userId === undefined
      )
        return;
      const nextSequence = ++sequence.current;
      const previousId = workspace?.id ?? null;
      api.setWorkspace(null);
      setSelection({ userId, id: null, pending: true });
      if (previousId !== null) {
        await client.cancelQueries({ queryKey: ['tenant', previousId] });
        client.removeQueries({ queryKey: ['tenant', previousId] });
      }
      if (nextSequence !== sequence.current) return;
      window.localStorage.setItem(`cykeen:workspace:${userId}`, String(id));
      setSelection({ userId, id, pending: false });
      api.setWorkspace(id);
    },
    [client, userId, workspace?.id],
  );

  const refetchWorkspaces = query.refetch;
  const refreshWorkspaces = useCallback(async () => {
    const result = await refetchWorkspaces();
    const next = result.data || emptyWorkspaces;
    workspacesRef.current = next;
    return next;
  }, [refetchWorkspaces]);

  useEffect(() => {
    const checkAccess = (event: Event) => {
      const id = (event as CustomEvent<{ workspaceId: number }>).detail?.workspaceId;
      if (id !== workspace?.id || userId === undefined || accessCheckInFlight.current) return;
      const last = lastAccessCheck.current;
      if (last?.id === id && Date.now() - last.at < 5_000) return;
      lastAccessCheck.current = { id, at: Date.now() };
      accessCheckInFlight.current = true;
      void refreshWorkspaces()
        .then(async (available) => {
          if (available.some((item) => item.id === id)) return; // Ordinary resource 404.
          ++sequence.current;
          api.setWorkspace(null);
          setSelection({ userId, id: null, pending: true });
          await client.cancelQueries({ queryKey: ['tenant', id] });
          client.removeQueries({ queryKey: ['tenant', id] });
          const nextId = available[0]?.id ?? null;
          if (nextId === null) window.localStorage.removeItem(`cykeen:workspace:${userId}`);
          else window.localStorage.setItem(`cykeen:workspace:${userId}`, String(nextId));
          setSelection({ userId, id: nextId, pending: false });
          api.setWorkspace(nextId);
        })
        .catch(() => {
          // Keep the current selection until discovery succeeds.
        })
        .finally(() => {
          accessCheckInFlight.current = false;
        });
    };
    window.addEventListener('cykeen:workspace-access-check', checkAccess);
    return () => window.removeEventListener('cykeen:workspace-access-check', checkAccess);
  }, [client, refreshWorkspaces, userId, workspace?.id]);

  const value = useMemo(
    () => ({
      workspaces,
      workspace,
      loading:
        userId !== undefined &&
        !query.error &&
        (query.isPending || !query.data || Boolean(selected?.pending)),
      error: query.error instanceof Error ? query.error : null,
      selectWorkspace,
      refreshWorkspaces,
    }),
    [
      workspaces,
      workspace,
      userId,
      query.isPending,
      query.data,
      query.error,
      selected,
      selectWorkspace,
      refreshWorkspaces,
    ],
  );

  return <WorkspaceContext value={value}>{children}</WorkspaceContext>;
}
