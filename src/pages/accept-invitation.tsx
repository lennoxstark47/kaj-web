import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, read } from '../api/client';
import { formErrors } from '../api/errors';
import { meQuery } from '../api/queries';
import { TextField } from '../components/field';
import { SignedOutForm, SignedOutPage } from '../layout/signed-out';
import { useTitle } from '../use-title';
import { useLinkToken } from './use-link-token';

export function AcceptInvitation() {
  const token = useLinkToken();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const client = useQueryClient();
  const invitation = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => read(api.POST('/api/v1/invitations/preview', { body: { token } })),
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
  useTitle(invitation.data && `Join ${invitation.data.workspaceName}`);
  const isNew = invitation.data?.hasAccount === false;
  const join = useMutation({
    mutationFn: () =>
      read(
        api.POST('/api/v1/invitations/accept', {
          body: { token, password, ...(isNew ? { name } : {}) },
        }),
      ),
    onSuccess: async ({ workspace }) => {
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'invitation' });
      await client.fetchQuery(meQuery);
      await navigate(`/w/${workspace}/projects`, { replace: true });
    },
  });
  if (invitation.isPending) return null;
  if (invitation.isError) {
    return <SignedOutPage title="This invitation doesn't work" intro={invitation.error.message} />;
  }
  const { workspaceName, email } = invitation.data;
  const { fields, form } = formErrors(join.error, ['name', 'password']);
  return (
    <SignedOutPage
      title={`Join ${workspaceName}`}
      intro={isNew ? undefined : 'You already have a Kaj account. Enter your password to join.'}
    >
      <SignedOutForm
        onSubmit={join.mutate}
        busy={join.isPending}
        label="Join workspace"
        error={form}
      >
        <TextField label="Email" type="email" autoComplete="username" value={email} disabled />
        {isNew && (
          <TextField
            label="Your name"
            autoComplete="name"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={fields.name}
          />
        )}
        <TextField
          label={isNew ? 'Choose a password' : 'Password'}
          type="password"
          autoComplete={isNew ? 'new-password' : 'current-password'}
          autoFocus={!isNew}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fields.password}
          hint={isNew ? 'At least 10 characters' : undefined}
        />
      </SignedOutForm>
    </SignedOutPage>
  );
}
