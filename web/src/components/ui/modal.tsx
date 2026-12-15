import { useRef, type ReactNode, type RefObject } from 'react';
import { Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { IconButton } from './button';
import { cn } from '@/lib/utils';

export function Modal({
  title,
  description,
  children,
  open,
  onOpenChange,
  wide = false,
  returnFocusRef,
}: {
  title: string;
  description: string;
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wide?: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content
          className={cn('modal-content', wide && 'modal-wide')}
          onOpenAutoFocus={() => {
            returnFocus.current =
              returnFocusRef?.current ||
              (document.activeElement instanceof HTMLElement ? document.activeElement : null);
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = returnFocus.current;
            requestAnimationFrame(() => {
              if (target?.isConnected && target !== document.body) target.focus();
              else document.getElementById('main-content')?.focus();
            });
          }}
        >
          <header className="modal-header">
            <div>
              <p className="eyebrow">CYKEEN / YOUR WORK</p>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Description>{description}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <IconButton aria-label="Close dialog">
                <X />
              </IconButton>
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
