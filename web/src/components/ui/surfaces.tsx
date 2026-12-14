import { useId, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Panel({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('ui-panel', className)} {...props} />;
}
export function PanelHeader({ className, ...props }: ComponentProps<'header'>) {
  return <header className={cn('ui-panel-header', className)} {...props} />;
}
export function ItemList({ className, ...props }: ComponentProps<'ul'>) {
  return <ul className={cn('ui-list', className)} {...props} />;
}
export function ListItem({ className, ...props }: ComponentProps<'li'>) {
  return <li className={cn('ui-list-item', className)} {...props} />;
}
export function DataTable({
  caption,
  className,
  children,
  ...props
}: ComponentProps<'table'> & { caption: string }) {
  const id = useId();
  return (
    <div className="ui-table-scroll" role="region" aria-labelledby={id} tabIndex={0}>
      <table className={cn('ui-table', className)} {...props}>
        <caption id={id}>{caption}</caption>
        {children}
      </table>
    </div>
  );
}
