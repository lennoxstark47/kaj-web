import clsx from 'clsx';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  GitCommitHorizontal,
  Link as LinkIcon,
  Unlink,
} from 'lucide-react';
import { useId, useState } from 'react';
import { formErrors } from '../../api/errors';
import {
  useLinkPullRequest,
  useUnlinkPullRequest,
  type Issue,
  type PullRequest,
} from '../../api/queries';
import { Button, IconButton } from '../../components/button';
import { useMinute } from '../../components/claude-note';
import { useCopy } from '../../components/copy';
import { FormDialog } from '../../components/dialog';
import { TextField } from '../../components/field';
import { Menu, MenuItem } from '../../components/menu';
import {
  PullRequestIcon,
  PullRequestLabel,
  PullRequestResults,
  pullRequestStates,
  shortAgoInText,
  shortRepository,
} from '../../components/pull-request';
import { useToast } from '../../components/toast';

/**
 * Pull requests that belong to the issue, or the name for its branch while there is none. The server
 * leaves pull requests out when the project uses no repository.
 */
export function Development({ issue, canWrite }: { issue: Issue; canWrite: boolean }) {
  useMinute();
  const [linking, setLinking] = useState(false);
  const copy = useCopy();
  if (!issue.permissions.includes('development.view')) return null;
  const pulls = issue.pullRequests;
  return (
    <section aria-label="Development" className="overflow-hidden rounded-8 border border-line">
      <div className="flex h-11.5 items-center border-b border-line pr-1 pl-4">
        <h2 className="flex-1 text-body-md-strong">Development</h2>
        {canWrite && pulls && (
          <Button kind="subtle" onClick={() => setLinking(true)}>
            Link pull request
          </Button>
        )}
      </div>
      {!pulls?.length ? (
        <div className="flex flex-col gap-2 p-4">
          <div className="flex items-center gap-1 rounded-6 bg-bg-sunken py-0.5 pr-1 pl-3">
            <code title={issue.branch} className="min-w-0 flex-1 truncate font-mono text-code">
              {issue.branch}
            </code>
            <IconButton
              icon={Copy}
              label="Copy branch name"
              onClick={() => void copy(issue.branch, 'Branch name')}
            />
          </div>
          <p className="text-text-subtle">
            {pulls
              ? 'No pull requests yet. Use this name for the branch, and its pull request shows here.'
              : 'Use this name for the branch, so that everyone can find the issue it belongs to.'}
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4 p-4">
          {pulls.map((pull) => (
            <PullRequestView key={pull.id} pull={pull} issueKey={issue.key} canWrite={canWrite} />
          ))}
        </ul>
      )}
      {linking && <LinkPullRequest issueKey={issue.key} onClose={() => setLinking(false)} />}
    </section>
  );
}

function PullRequestView({
  pull,
  issueKey,
  canWrite,
}: {
  pull: PullRequest;
  issueKey: string;
  canWrite: boolean;
}) {
  const copy = useCopy();
  const unlink = useUnlinkPullRequest(issueKey);
  const link = useLinkPullRequest(issueKey);
  const toast = useToast();
  const name = `${shortRepository(pull.repository)} #${pull.number}`;
  const problem = (error: Error) =>
    toast({ problem: true, title: `${issueKey} didn't change`, detail: error.message });
  const when = pull.mergedAt
    ? `merged ${shortAgoInText(pull.mergedAt)}`
    : pull.closedAt
      ? `closed ${shortAgoInText(pull.closedAt)}`
      : `updated ${shortAgoInText(pull.updatedAt)}`;
  return (
    <li className="flex flex-col gap-2 border-b border-line pb-4 last:border-b-0 last:pb-0">
      <div>
        <div className="flex items-start gap-1.5">
          <PullRequestIcon state={pull.state} />
          <a
            href={pull.url}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 flex-1 rounded-4 text-body-md-strong wrap-anywhere text-brand-600 hover:underline"
          >
            {pull.title}
            <span className="sr-only"> (opens GitHub)</span>
          </a>
          <Menu
            align="end"
            label={`Actions for ${name}`}
            trigger={
              <IconButton icon={Ellipsis} label={`Actions for ${name}`} className="-my-1.5 -mr-2" />
            }
          >
            <MenuItem icon={LinkIcon} onSelect={() => void copy(pull.url, 'Link')}>
              Copy link
            </MenuItem>
            {canWrite && (
              <MenuItem
                icon={Unlink}
                onSelect={() =>
                  unlink.mutate(pull.id, {
                    onSuccess: () =>
                      toast({
                        title: `${name} unlinked`,
                        detail: `It no longer shows on ${issueKey}. Nothing changed on GitHub.`,
                        action: {
                          label: 'Undo',
                          run: () => link.mutate(pull.url, { onError: problem }),
                        },
                      }),
                    onError: problem,
                  })
                }
              >
                Unlink from {issueKey}
              </MenuItem>
            )}
          </Menu>
        </div>
        {/* Below the menu too, so that the line has room to stay one line. */}
        <p
          title={`${pull.repository}, from ${pull.branch} into ${pull.baseBranch}`}
          className="pt-0.5 pl-6.5 text-body-sm wrap-anywhere text-text-subtle"
        >
          {[name, pull.author, pull.fromFork && 'from a fork', when].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-6.5">
        <PullRequestLabel state={pull.state} />
        <PullRequestResults pull={pull} />
      </div>
      {!pull.updating && (
        <p className="pl-6.5 text-body-sm text-text-subtlest">
          No longer updated. This is how it last was.
        </p>
      )}
      <Commits pull={pull} />
    </li>
  );
}

const shownAtFirst = 10;

function Commits({ pull }: { pull: PullRequest }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const id = useId();
  const { commits, commitCount } = pull;
  if (commits.length === 0) return null;
  const Chevron = open ? ChevronDown : ChevronRight;
  const shown = all ? commits : commits.slice(0, shownAtFirst);
  return (
    <div className="flex flex-col items-start gap-2 pl-6.5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 rounded-4 text-body-sm-strong text-text-subtle hover:text-text-default"
      >
        <Chevron size={16} aria-hidden />
        {commitCount === 1 ? '1 commit' : `${commitCount} commits`}
      </button>
      <ol id={id} hidden={!open} className={clsx('flex-col gap-2.5 self-stretch', open && 'flex')}>
        {shown.map(({ sha, message, author, at }) => (
          <li key={sha} className="flex gap-2">
            <GitCommitHorizontal
              size={16}
              aria-hidden
              className={clsx('shrink-0', pullRequestStates[pull.state].text)}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-body-sm">
              <a
                href={`${pull.url}/commits/${sha}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-4 wrap-anywhere hover:underline"
              >
                {message || 'No message'}
                <span className="sr-only"> (opens GitHub)</span>
              </a>
              <p className="text-text-subtle">
                {sha.slice(0, 7)} · {author} · {shortAgoInText(at)}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {open && shown.length < commits.length && (
        <Button kind="subtle" className="-ml-3" onClick={() => setAll(true)}>
          Show all {commits.length}
        </Button>
      )}
      {open && all && commits.length < commitCount && (
        <p className="text-body-sm text-text-subtlest">
          GitHub gives Kaj the first {commits.length}. The rest are on GitHub.
        </p>
      )}
    </div>
  );
}

function LinkPullRequest({ issueKey, onClose }: { issueKey: string; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const link = useLinkPullRequest(issueKey);
  const toast = useToast();
  const { fields, form } = formErrors(link.error, ['url']);
  return (
    <FormDialog
      open
      title="Link pull request"
      description={`With ${issueKey} in its branch name, title or description, a pull request is linked by itself.`}
      submitLabel="Link pull request"
      onClose={onClose}
      onSubmit={() =>
        link.mutate(url, {
          onSuccess: () => {
            onClose();
            toast({ title: `Pull request linked to ${issueKey}` });
          },
        })
      }
      busy={link.isPending}
      error={form}
    >
      <TextField
        label="Address on GitHub"
        type="url"
        autoComplete="off"
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        error={fields.url}
        hint="Copy it from the pull request's page."
      />
    </FormDialog>
  );
}
