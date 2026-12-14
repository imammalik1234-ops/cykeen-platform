import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './button';

export function Pagination({
  page,
  pageCount,
  onPageChange,
  pending = false,
  label = 'Pagination',
}: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  pending?: boolean;
  label?: string;
}) {
  const count = Math.max(0, Math.floor(pageCount));
  const current = count === 0 ? 0 : Math.max(1, Math.min(Math.floor(page), count));
  return (
    <nav className="ui-pagination" aria-label={label} aria-busy={pending}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending || current <= 1}
        onClick={() => onPageChange(current - 1)}
      >
        <ChevronLeft aria-hidden="true" /> Previous
      </Button>
      <span role="status">
        Page {current} of {count}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending || current >= count}
        onClick={() => onPageChange(current + 1)}
      >
        Next <ChevronRight aria-hidden="true" />
      </Button>
    </nav>
  );
}
