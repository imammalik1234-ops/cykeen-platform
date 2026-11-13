import { cn } from '@/lib/utils';

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <img
      className={cn('brand', light && 'brand-light')}
      src={`/brand/cykeen-logo-${light ? 'dark' : 'light'}.svg`}
      alt="CYKEEN"
      width="224"
      height="52"
    />
  );
}
