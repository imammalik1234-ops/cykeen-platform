import { useEffect, useRef, useState } from 'react';
import { Dialog } from 'radix-ui';
import { Menu } from 'lucide-react';
import { IconButton } from '@/components/ui/button';
import { SidebarContent } from './sidebar';

export function MobileNavigation() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const desktop = window.matchMedia?.('(min-width: 64rem)');
    if (!desktop) return;
    const closeOnDesktop = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <IconButton
          ref={trigger}
          variant="ghost"
          className="mobile-menu"
          aria-label="Open navigation"
        >
          <Menu />
        </IconButton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="mobile-overlay" />
        <Dialog.Content
          className="mobile-sidebar"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            requestAnimationFrame(() => {
              if (trigger.current?.getClientRects().length) trigger.current.focus();
              else document.getElementById('main-content')?.focus();
            });
          }}
        >
          <Dialog.Title className="sr-only">Navigation</Dialog.Title>
          <Dialog.Description className="sr-only">
            Navigate your workspace. Escape closes navigation.
          </Dialog.Description>
          <SidebarContent close={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
