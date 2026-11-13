import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { Brand } from './brand';
import { Button } from '@/components/ui/button';

export function RouteError() {
  return (
    <main className="session-loading px-6 text-center">
      <Brand />
      <div>
        <h1 className="text-2xl font-semibold">Let’s find our focus again.</h1>
        <p className="mt-3 max-w-sm leading-7">
          This page couldn’t be displayed. Try reloading, or return to your overview.
        </p>
      </div>
      <div className="flex gap-3">
        <Button onClick={() => window.location.reload()}>
          <RefreshCw /> Reload page
        </Button>
        <Button variant="outline" asChild>
          <Link to="/">Back to overview</Link>
        </Button>
      </div>
    </main>
  );
}
