import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api, type PublicUser } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { Button } from '@/components/ui/button';

function mentionToken(email: string) {
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w@])@${escaped}(?![\\w.@+-])`, 'g');
}

export function MentionComposer({
  taskId,
  body,
  setBody,
  selected,
  setSelected,
  disabled,
}: {
  taskId: number;
  body: string;
  setBody: (value: string) => void;
  selected: PublicUser[];
  setSelected: (value: PublicUser[]) => void;
  disabled?: boolean;
}) {
  const { workspace } = useWorkspace();
  const input = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const [trigger, setTrigger] = useState<{ start: number; end: number; term: string } | null>(null);
  const [search, setSearch] = useState('');
  const [index, setIndex] = useState(0);
  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    if (caret === null) return;
    pendingCaret.current = null;
    input.current?.focus();
    input.current?.setSelectionRange(caret, caret);
  }, [body]);
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(trigger?.term || ''), 180);
    return () => window.clearTimeout(timer);
  }, [trigger?.term]);
  const suggestions = useInfiniteQuery({
    queryKey: workspaceQueryKey(workspace, 'mention-candidates', taskId, search),
    queryFn: ({ pageParam, signal }) => api.mentionCandidates(taskId, search, pageParam, signal),
    enabled: !!trigger && !disabled && search === trigger.term,
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === 25 ? pages.length * 25 : undefined),
    staleTime: 0,
    retry: false,
  });
  const choices =
    search === trigger?.term && !suggestions.isError ? suggestions.data?.pages.flat() || [] : [];
  function detect(value: string, caret: number) {
    const match = value.slice(0, caret).match(/(?:^|\s)@([^\s@]*)$/);
    setTrigger(match ? { start: caret - match[1].length - 1, end: caret, term: match[1] } : null);
    setIndex(0);
  }
  function change(value: string, caret: number) {
    setBody(value);
    setSelected(selected.filter((user) => mentionToken(user.email).test(value)));
    detect(value, caret);
  }
  function choose(user: PublicUser) {
    if (!trigger || (selected.length >= 20 && !selected.some((u) => u.id === user.id))) return;
    const token = `@${user.email} `;
    const next = body.slice(0, trigger.start) + token + body.slice(trigger.end);
    if (next.length > 2000) return;
    const caret = trigger.start + token.length;
    pendingCaret.current = caret;
    setBody(next);
    if (!selected.some((u) => u.id === user.id)) setSelected([...selected, user]);
    setTrigger(null);
  }
  function keyboard(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!trigger) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setTrigger(null);
    } else if (choices.length && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Enter') choose(choices[index] || choices[0]);
      else
        setIndex((index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length);
    }
  }
  return (
    <div className="mention-composer">
      <label htmlFor="comment">Add a comment</label>
      <textarea
        id="comment"
        ref={input}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={!!trigger}
        aria-controls={trigger ? 'mention-options' : undefined}
        aria-activedescendant={
          trigger && choices[index] ? `mention-option-${choices[index].id}` : undefined
        }
        aria-describedby="mention-help"
        value={body}
        onChange={(e) => change(e.target.value, e.target.selectionStart)}
        onClick={(e) => detect(body, e.currentTarget.selectionStart)}
        onKeyDown={keyboard}
        maxLength={2000}
        rows={3}
        placeholder="Add a thought, or @mention a participant…"
        disabled={disabled}
        required
      />
      <p id="mention-help" className="field-hint">
        Type @ to select someone who can access this task. Up to 20 mentions.
      </p>
      {selected.length > 0 && (
        <ul className="mention-chips" aria-label="Selected mentions">
          {selected.map((user) => (
            <li key={user.id}>
              @{user.email}
              <button
                type="button"
                disabled={disabled}
                aria-label={`Remove mention ${user.email}`}
                onClick={() => {
                  setSelected(selected.filter((u) => u.id !== user.id));
                  setBody(body.replace(mentionToken(user.email), '').replace(/ {2,}/g, ' '));
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {trigger && (
        <div className="mention-suggestions">
          {suggestions.isError ? (
            <div role="alert">
              {suggestions.error.message}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void suggestions.refetch()}
              >
                Retry suggestions
              </Button>
            </div>
          ) : (suggestions.isFetching && !choices.length) || search !== trigger.term ? (
            <p role="status">Finding eligible participants…</p>
          ) : !choices.length ? (
            <p>No eligible participants match.</p>
          ) : null}
          <ul role="listbox" id="mention-options" aria-label="Eligible task participants">
            {choices.map((user, position) => (
              <li
                role="option"
                aria-selected={position === index}
                id={`mention-option-${user.id}`}
                key={user.id}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setIndex(position)}
                onClick={() => choose(user)}
              >
                {user.email}
              </li>
            ))}
          </ul>
          {suggestions.hasNextPage && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={suggestions.isFetchingNextPage}
              onClick={() => void suggestions.fetchNextPage()}
            >
              More participants
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
