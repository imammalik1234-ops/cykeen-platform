import { Avatar as Primitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export function Avatar({
  name,
  src,
  className,
}: {
  name: string;
  src?: string;
  className?: string;
}) {
  const words = name.trim().split(/\s+/);
  const initials = (
    words.length > 1
      ? words
          .map((word) => word[0])
          .slice(0, 2)
          .join('')
      : name.slice(0, 2)
  ).toUpperCase();
  return (
    <Primitive.Root className={cn('ui-avatar', className)} role="img" aria-label={name}>
      {src && <Primitive.Image src={src} alt="" />}
      <Primitive.Fallback aria-hidden="true">{initials}</Primitive.Fallback>
    </Primitive.Root>
  );
}
