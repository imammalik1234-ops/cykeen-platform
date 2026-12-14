import { useState } from 'react';
import { AlertDialog } from 'radix-ui';
import { Button } from '@/components/ui/button';

export function ConfirmAction({
  label,
  description,
  action,
  disabled = false,
}: {
  label: string;
  description: string;
  action: () => Promise<unknown>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!pending) {
          setOpen(value);
          setError('');
        }
      }}
    >
      <AlertDialog.Trigger asChild>
        <Button type="button" variant="outline" disabled={disabled}>
          {label}
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="modal-overlay confirm-overlay" />
        <AlertDialog.Content className="confirm-content">
          <AlertDialog.Title>{label}?</AlertDialog.Title>
          <AlertDialog.Description>{description}</AlertDialog.Description>
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <div className="confirm-actions">
            <AlertDialog.Cancel asChild>
              <Button variant="outline" disabled={pending}>
                Cancel
              </Button>
            </AlertDialog.Cancel>
            <Button
              disabled={pending}
              onClick={async () => {
                setPending(true);
                setError('');
                try {
                  await action();
                  setOpen(false);
                } catch (failure) {
                  setError(
                    failure instanceof Error ? failure.message : 'Could not complete this action.',
                  );
                } finally {
                  setPending(false);
                }
              }}
            >
              {pending ? 'Working…' : 'Confirm'}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
