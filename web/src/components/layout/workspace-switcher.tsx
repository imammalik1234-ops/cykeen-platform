import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { MoreHorizontal, Plus, Settings2, TicketCheck } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { CreateWorkspaceForm } from '@/features/workspaces/create-workspace-form';

export function WorkspaceSwitcher() {
  const { workspace, workspaces, selectWorkspace } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const actionTrigger = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  function switchWorkspace(id: number) {
    if (id === workspace?.id) return;
    // A project URL belongs to its original workspace; switch to the new list.
    if (/^\/projects\/[^/]+/.test(location.pathname)) navigate('/projects');
    void selectWorkspace(id);
  }
  return (
    <div className="workspace-switcher">
      <label className="workspace-select-label">
        <span className="sr-only">Workspace</span>
        <select
          aria-label="Workspace"
          value={workspace?.id ?? ''}
          onChange={(event) => switchWorkspace(Number(event.target.value))}
        >
          {workspaces.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton ref={actionTrigger} aria-label="Workspace actions">
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          onCloseAutoFocus={(event) => {
            if (creating) event.preventDefault();
          }}
        >
          <DropdownMenuLabel className="menu-identity">
            <strong>{workspace?.name}</strong>
            <small>
              {workspace?.is_owner
                ? 'Workspace owner'
                : workspace?.role === 'admin'
                  ? 'Workspace admin'
                  : 'Workspace member'}
            </small>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setCreating(true)}>
            <Plus />
            Create workspace
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/invitations/accept">
              <TicketCheck />
              Accept an invitation
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/settings/workspace">
              <Settings2 />
              {workspace?.is_owner || workspace?.role === 'admin'
                ? 'Manage workspace'
                : 'Membership & settings'}
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Modal
        title="Create workspace"
        description="Start a shared space for your priorities. You will be its owner and can invite your team."
        open={creating}
        onOpenChange={setCreating}
        returnFocusRef={actionTrigger}
      >
        <CreateWorkspaceForm onCreated={() => setCreating(false)} />
      </Modal>
    </div>
  );
}
