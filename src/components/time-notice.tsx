import { Clock } from 'lucide-react';
import { useState } from 'react';
import { Link, useMatch } from 'react-router';
import { useAddress, type Project } from '../api/queries';
import { dayOf } from '../time';
import { Button } from './button';

const storageKey = (project: string) => `kaj-time-notice-${project}`;
/** A browser can refuse to store anything. The notice then comes back, which does no harm. */
const stored = {
  read: (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write: (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Dismissed until the page is loaded again.
    }
  },
};

/** What the settings are now, because that is what matters to the person reading. */
export function sayTimeSettings({ time, timeNotice }: Pick<Project, 'time' | 'timeNotice'>) {
  return (timeNotice?.changed ?? []).map((setting) =>
    setting === 'timeShared'
      ? time.sharedFrom
        ? `Everyone who can log time in this project can see time logged since ${dayOf(time.sharedFrom)}. Earlier entries stay private.`
        : 'Your time entries are private again. Only you, your project managers and workspace admins can see them.'
      : time.approval
        ? 'Timesheets are now approved each week. Submit your week when it is complete.'
        : 'Timesheets no longer need approval, so past weeks can be changed again.',
  );
}

/** Someone else changed who can see time, or whether weeks are approved. */
export function TimeNotice({ project }: { project: Project }) {
  const { workspace } = useAddress();
  const key = storageKey(`${workspace}/${project.key}`);
  const [seen, setSeen] = useState(() => stored.read(key));
  const onTime = useMatch('/w/:workspace/:key/time/*');
  const notice = project.timeNotice;
  if (!notice || notice.id === seen) return null;
  return (
    <section
      aria-label="Time settings changed"
      className="mx-8 mt-4 flex items-start gap-3 rounded-6 bg-brand-50 py-2 pr-2 pl-4"
    >
      <Clock size={16} aria-hidden className="mt-2 shrink-0 text-brand-700" />
      <div className="flex flex-1 flex-col gap-1 py-1.5">
        <h2 className="text-body-md-strong">{notice.by} changed the time settings</h2>
        {sayTimeSettings(project).map((text) => (
          <p key={text} className="text-text-subtle">
            {text}
          </p>
        ))}
      </div>
      {!onTime && project.permissions.includes('time.log_own') && (
        <Link
          to={`/w/${workspace}/${project.key}/time`}
          className="flex h-8 items-center rounded-6 px-3 text-body-md-strong text-brand-700 hover:underline"
        >
          Open Time
        </Link>
      )}
      <Button
        kind="subtle"
        onClick={() => {
          stored.write(key, notice.id);
          setSeen(notice.id);
        }}
      >
        Dismiss
      </Button>
    </section>
  );
}
