import type { ComponentProps, ReactNode } from 'react';
import { Toast as Primitive } from 'radix-ui';
import { X } from 'lucide-react';
import { IconButton } from './button';

export function ToastProvider({ children, ...props }: ComponentProps<typeof Primitive.Provider>) {
  return (
    <Primitive.Provider {...props}>
      {children}
      <Primitive.Viewport className="ui-toast-viewport" />
    </Primitive.Provider>
  );
}
export function Toast({
  title,
  children,
  tone = 'success',
  ...props
}: Omit<ComponentProps<typeof Primitive.Root>, 'title'> & {
  title: string;
  children?: ReactNode;
  tone?: 'success' | 'danger' | 'info';
}) {
  return (
    <Primitive.Root className="ui-toast" data-tone={tone} {...props}>
      <div>
        <Primitive.Title className="ui-toast-title">{title}</Primitive.Title>
        {children && <Primitive.Description>{children}</Primitive.Description>}
      </div>
      <Primitive.Close asChild>
        <IconButton aria-label="Dismiss notification">
          <X aria-hidden="true" />
        </IconButton>
      </Primitive.Close>
    </Primitive.Root>
  );
}
