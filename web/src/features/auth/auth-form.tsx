import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { useAuth } from './auth-context';
import { api } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const credentialsSchema = z.object({
  email: z
    .string()
    .trim()
    .min(3, 'Enter your email address.')
    .max(254)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.')
    .transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(12, 'Use at least 12 characters.')
    .max(128, 'Use no more than 128 characters.'),
});
type FormValues = z.input<typeof credentialsSchema>;

export function AuthForm({ register }: { register: boolean }) {
  const { login } = useAuth();
  const [visible, setVisible] = useState(false);
  const [success, setSuccess] = useState(false);
  const {
    register: field,
    handleSubmit,
    resetField,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { email: '', password: '' },
  });
  const submit = handleSubmit(async (values) => {
    try {
      if (register) {
        await api.register(values);
        resetField('password');
        setSuccess(true);
      } else await login(values);
    } catch (error) {
      setError('root', {
        message: error instanceof Error ? error.message : 'Something went wrong. Please try again.',
      });
    }
  });
  return (
    <>
      {success ? (
        <div className="space-y-5">
          <p role="status" className="feedback feedback-success">
            Account created. You can now sign in with your email and password.
          </p>
          <Button asChild className="w-full">
            <Link to="/login">
              Continue to sign in <ArrowRight />
            </Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="auth-form">
          <div className="field">
            <label htmlFor="email">Email address</label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              placeholder="you@company.com"
              maxLength={254}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'email-error' : undefined}
              {...field('email')}
            />
            {errors.email && (
              <p id="email-error" role="alert" className="field-error">
                {errors.email.message}
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="password-input">
              <Input
                id="password"
                type={visible ? 'text' : 'password'}
                autoComplete={register ? 'new-password' : 'current-password'}
                placeholder="Enter your password"
                maxLength={128}
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : 'password-hint'}
                {...field('password')}
              />
              <button
                type="button"
                aria-label={visible ? 'Hide password' : 'Show password'}
                aria-pressed={visible}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <p
              id={errors.password ? 'password-error' : 'password-hint'}
              role={errors.password ? 'alert' : undefined}
              className={errors.password ? 'field-error' : 'field-hint'}
            >
              {errors.password?.message || '12–128 characters. Every character counts.'}
            </p>
          </div>
          {errors.root && (
            <p role="alert" className="feedback feedback-danger">
              {errors.root.message}
            </p>
          )}
          <Button className="auth-submit" disabled={isSubmitting} type="submit">
            {isSubmitting && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {isSubmitting
              ? register
                ? 'Creating account…'
                : 'Signing in…'
              : register
                ? 'Create account'
                : 'Sign in'}
            <ArrowRight className="ml-auto" aria-hidden="true" />
          </Button>
        </form>
      )}
      <p className="auth-switch">
        {register ? 'Already have an account?' : 'New to CYKEEN?'}{' '}
        <Link to={register ? '/login' : '/register'}>
          {register ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </>
  );
}
