import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api/client';
import { formErrors } from '../api/errors';
import { meQuery } from '../api/queries';
import { TextField } from '../components/field';
import { SignedOutForm, SignedOutPage } from '../layout/signed-out';
import { useTitle } from '../use-title';
import { safeNext } from './safe-next';

export function SignIn() {
  useTitle('Sign in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [search] = useSearchParams();
  const { state } = useLocation() as { state: { notice?: string } | null };
  const navigate = useNavigate();
  const client = useQueryClient();
  const signIn = useMutation({
    mutationFn: () => api.POST('/api/v1/auth/login', { body: { email, password } }),
    onSuccess: async () => {
      client.clear();
      // Applies the saved theme before the first page shows.
      await client.fetchQuery(meQuery);
      await navigate(safeNext(search.get('next')), { replace: true });
    },
  });
  const { fields, form } = formErrors(signIn.error, ['email', 'password']);
  return (
    <SignedOutPage title="Sign in" intro={state?.notice}>
      <SignedOutForm onSubmit={signIn.mutate} busy={signIn.isPending} label="Sign in" error={form}>
        <TextField
          label="Email"
          type="email"
          name="email"
          autoComplete="username"
          autoFocus
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={fields.email}
        />
        <TextField
          label="Password"
          type="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fields.password}
        />
      </SignedOutForm>
      <Link
        to="/forgot-password"
        className="self-center rounded-4 text-body-md-strong text-brand-600 hover:underline"
      >
        Forgot your password?
      </Link>
    </SignedOutPage>
  );
}
