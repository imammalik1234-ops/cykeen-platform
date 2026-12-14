import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { useAuth } from './auth-context';
import { AuthForm } from './auth-form';
import { Brand } from '@/components/layout/brand';
import { BrandArt } from '@/components/layout/brand-art';
import { config } from '@/lib/config';

export function RegisterPage() {
  return <LoginPage register />;
}
export function LoginPage({ register = false }: { register?: boolean }) {
  const { session, expired } = useAuth();
  const location = useLocation();
  const destination = location.state?.from || '/';
  if (session) return <Navigate to={destination} replace />;
  return (
    <div className="auth-canvas">
      <a href="#sign-in" className="skip-link">
        Skip to sign in
      </a>
      <BrandArt />
      <header className="auth-header">
        <Link to="/login" aria-label="CYKEEN home">
          <Brand />
        </Link>
        <a href={config.legacyUrl}>
          Open legacy client <ArrowUpRight size={15} />
        </a>
      </header>
      <main id="sign-in" className="auth-composition">
        <section className="auth-message page-enter" aria-label="About CYKEEN">
          <p className="eyebrow">
            <span /> GOOD WORK STARTS WITH A CLEARER SPACE
          </p>
          <h1>
            Less busywork.
            <br />
            More <em>possibility.</em>
          </h1>
          <p>
            Bring a little clarity to your day.
            <br />
            And a lot more colour to your work.
          </p>
          <div className="auth-signature" aria-hidden="true">
            <span>MAKE SPACE.</span>
            <strong>
              Make your move <ArrowUpRight size={24} />
            </strong>
          </div>
        </section>
        <section className="auth-card page-enter" aria-labelledby="auth-title">
          <span className="auth-chapter">
            <span /> YOUR NEXT CHAPTER
          </span>
          <h2 id="auth-title">{register ? 'Make space for progress.' : 'Welcome back.'}</h2>
          <p className="auth-intro">
            {register
              ? 'A fresh start. A clearer way to get things done.'
              : 'Your ideas. Your priorities. Your next great day.'}
          </p>
          {expired && (
            <p role="status" className="feedback feedback-warning">
              Your session has expired. Sign in again to continue.
            </p>
          )}
          <AuthForm register={register} />
          <div className="auth-trust">
            <ShieldCheck size={15} /> Sign in securely. Get back to what matters.
          </div>
        </section>
      </main>
      <footer className="auth-footer">
        <span>&copy; {new Date().getFullYear()} CYKEEN</span>
        <span>A clearer way forward.</span>
      </footer>
    </div>
  );
}
