import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api/client';
import { formErrors } from '../api/errors';
import { TextField } from '../components/field';
import { SignedOutForm, SignedOutPage } from '../layout/signed-out';
import { useTitle } from '../use-title';
import { useLinkToken } from './use-link-token';

export function ResetPassword() {
  useTitle('Choose a new password');
  const token = useLinkToken();
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const link = useQuery({
    queryKey: ['reset-link', token],
    queryFn: () =>
      api.POST('/api/v1/auth/password-reset/check', { body: { token } }).then(() => true),
    refetchOnWindowFocus: false,
  });
  const save = useMutation({
    mutationFn: () => api.POST('/api/v1/auth/password-reset', { body: { token, password } }),
    onSuccess: () =>
      navigate('/sign-in', {
        replace: true,
        state: { notice: 'Your password has changed. Sign in with the new one.' },
      }),
  });
  if (link.isPending) return null;
  if (link.isError) {
    return (
      <SignedOutPage title="This link doesn't work" intro={link.error.message}>
        <Link
          to="/forgot-password"
          className="self-center rounded-4 text-body-md-strong text-brand-600 hover:underline"
        >
          Get a new link
        </Link>
      </SignedOutPage>
    );
  }
  const { fields, form } = formErrors(save.error, ['password']);
  return (
    <SignedOutPage title="Choose a new password" intro="You'll be signed out everywhere else.">
      <SignedOutForm
        onSubmit={save.mutate}
        busy={save.isPending}
        label="Save password"
        error={form}
      >
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          autoFocus
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fields.password}
          hint="At least 10 characters"
        />
      </SignedOutForm>
    </SignedOutPage>
  );
}
