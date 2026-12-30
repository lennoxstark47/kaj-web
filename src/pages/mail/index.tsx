import type { ReactNode } from 'react';
import { useMailSettings, useUpdateMailSettings, useWorkspace } from '../../api/queries';
import { Button } from '../../components/button';
import { LoadProblem } from '../../components/notes';
import { AdminNeeded } from '../../components/role-needed';
import { useToast } from '../../components/toast';
import { useTitle } from '../../use-title';
import { WorkspaceSegments } from '../people';

/* Which mail service invitations go through first. Screen 62. */

export function MailSettingsPage() {
  const { data: workspace } = useWorkspace();
  useTitle('Email', workspace?.name);
  if (!workspace?.permissions.includes('workspace.integrations')) {
    return <AdminNeeded workspace={workspace} />;
  }
  return <Settings />;
}

function Settings() {
  const settings = useMailSettings();
  if (settings.error && !settings.data) {
    return <LoadProblem error={settings.error} retry={() => void settings.refetch()} />;
  }
  if (!settings.data) return null;
  const { services } = settings.data;
  return (
    <div className="flex flex-col gap-6 p-8">
      <WorkspaceSegments />
      <div className="flex flex-col gap-1">
        <h1 className="text-title-lg">Email</h1>
        <p className="text-text-subtle">
          {services.length > 0
            ? 'Invitations to this workspace go out by email. Their links also work when you send them yourself.'
            : 'This Kaj server can’t send email. Send people the link of their invitation yourself.'}
        </p>
      </div>
      {services.length > 0 && <Services services={services} />}
    </div>
  );
}

function Services({ services }: { services: { id: string; name: string }[] }) {
  const update = useUpdateMailSettings();
  const toast = useToast();
  const [first, ...others] = services;
  const putFirst = ({ id, name }: { id: string; name: string }) =>
    update.mutate(
      { first: id },
      {
        onSuccess: () => toast({ title: `${name} goes first` }),
        onError: (error) =>
          toast({ problem: true, title: 'Nothing changed', detail: error.message }),
      },
    );
  const row = (label: string, name: string, action?: ReactNode) => (
    <div
      key={name}
      className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2 last:border-b-0"
    >
      <dt className="w-30 shrink-0 text-text-subtle">{label}</dt>
      <dd className="min-w-40 flex-1">{name}</dd>
      {action && <dd>{action}</dd>}
    </div>
  );
  return (
    <section aria-labelledby="services" className="flex max-w-180 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="services" className="text-title-sm">
          Mail services
        </h2>
        <p className="text-text-subtle">
          {others.length > 0
            ? 'If the first one can’t send an email, Kaj tries the other at once, and then both again for some hours.'
            : 'If it can’t send an email, Kaj tries again for some hours. The people who run this server can add a second service.'}
        </p>
      </div>
      <dl className="rounded-6 border border-line">
        {row(others.length > 0 ? 'First' : 'Service', first!.name)}
        {others.map((service) =>
          row(
            'If it fails',
            service.name,
            <Button kind="secondary" busy={update.isPending} onClick={() => putFirst(service)}>
              Put {service.name} first
            </Button>,
          ),
        )}
      </dl>
      {others.length > 0 && (
        <p className="text-body-sm text-text-subtle">
          Password resets don’t belong to a workspace, so they use this server’s own order.
        </p>
      )}
    </section>
  );
}
