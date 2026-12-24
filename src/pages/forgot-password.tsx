import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/client';
import { formErrors } from '../api/errors';
import { TextField } from '../components/field';
import { SignedOutForm, SignedOutPage } from '../layout/signed-out';
import { useTitle } from '../use-title';

export function ForgotPassword() {
  useTitle('Reset your password');
  const [email, setEmail] = useState('');
  const ask = useMutation({
    mutationFn: () => api.POST('/api/v1/auth/password-reset/request', { body: { email } }),
  });
  const { fields, form } = formErrors(ask.error, ['email']);
  const back = (
    <Link
      to="/sign-in"
      className="self-center rounded-4 text-body-md-strong text-brand-600 hover:underline"
    >
      Back to sign in
    </Link>
  );
  if (ask.isSuccess) {
    return (
      <SignedOutPage
        title="Check your email"
        intro={`If ${email.trim()} has a Kaj account, a link to choose a new password is on its way. It works for one hour.`}
      >
        {back}
      </SignedOutPage>
    );
  }
  return (
    <SignedOutPage title="Reset your password" intro="We'll email you a link to choose a new one.">
      <SignedOutForm
        onSubmit={ask.mutate}
        busy={ask.isPending}
        label="Email me a link"
        error={form}
      >
        <TextField
          label="Email"
          type="email"
          autoComplete="username"
          autoFocus
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={fields.email}
        />
      </SignedOutForm>
      {back}
    </SignedOutPage>
  );
}
