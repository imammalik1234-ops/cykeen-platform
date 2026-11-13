import { Brand } from './brand';

export function LoadingScreen() {
  return (
    <main className="session-loading">
      <Brand />
      <div className="loading-track" aria-hidden="true">
        <span />
      </div>
      <p role="status">Restoring your session…</p>
      <span className="eyebrow">A LITTLE CLARITY IS ON ITS WAY</span>
    </main>
  );
}
