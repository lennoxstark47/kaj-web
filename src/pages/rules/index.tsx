import { ArrowDown, ArrowUp, ChevronLeft, Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  useAddress,
  useOrderRules,
  useRemoveRule,
  useRules,
  useUpdateProject,
  useUpdateRule,
  type Rule,
  type RuleChoices,
} from '../../api/queries';
import { Button, IconButton } from '../../components/button';
import { useMinute } from '../../components/claude-note';
import { FormDialog } from '../../components/dialog';
import { Avatar } from '../../components/identity';
import { Menu, MenuDivider, MenuItem } from '../../components/menu';
import { LoadProblem } from '../../components/notes';
import { RoleNeeded } from '../../components/role-needed';
import { RuleMark, rulePath } from '../../components/rule';
import { Switch } from '../../components/switch';
import { rowStyle, Table, Th } from '../../components/table';
import { useToast } from '../../components/toast';
import { timeAgo } from '../../time';
import { useTitle } from '../../use-title';
import { useCurrentProject } from '../project';
import { SettingsSegments } from '../time-settings';
import { readyMade } from './ready-made';
import { ResultWords } from './result';
import { sentenceOf } from './words';

export function useRulesBase() {
  const { workspace, key } = useAddress();
  return `/w/${workspace}/${key}/settings/rules`;
}

export const BackToRules = () => (
  <Link
    to={useRulesBase()}
    className="flex w-fit items-center gap-1 rounded-4 text-text-subtle hover:underline"
  >
    <ChevronLeft size={16} aria-hidden />
    Rules
  </Link>
);

/** The rules of a project. Developers see them too, so a card that moves by itself is no mystery. */
export function RulesPage() {
  const project = useCurrentProject();
  useTitle('Rules', project.name);
  useMinute();
  const rules = useRules();
  const navigate = useNavigate();
  const base = useRulesBase();
  if (!project.permissions.includes('automation.view')) {
    return <RoleNeeded role="developer" page="Rules" />;
  }
  if (rules.error && !rules.data) {
    return <LoadProblem error={rules.error} retry={() => void rules.refetch()} />;
  }
  if (!rules.data) return null;
  const { rules: all, choices, mostActive } = rules.data;
  const canManage = project.permissions.includes('automation.manage') && !project.archived;
  const none = all.length === 0;
  const on = all.filter((rule) => rule.enabled).length;
  return (
    <div className="flex flex-col gap-6 px-8 pt-6 pb-8">
      {project.permissions.includes('project.settings') && <SettingsSegments />}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex min-w-60 flex-1 flex-col gap-1">
          <h2 className="text-title-sm">Rules</h2>
          <p className="text-text-subtle">
            {none
              ? 'Kaj can do routine moves by itself, and history always says which rule did it.'
              : 'Kaj does these by itself when something happens. They run from top to bottom.'}
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            {!none && (
              <Button kind="secondary" onClick={() => void navigate(`${base}/ready-made`)}>
                Ready-made rules
              </Button>
            )}
            <Button onClick={() => void navigate(`${base}/new`)}>New rule</Button>
          </div>
        )}
      </div>
      {none ? (
        canManage ? (
          <ReadyMadeList choices={choices} />
        ) : (
          <p className="text-text-subtlest">This project has no rules yet.</p>
        )
      ) : (
        <>
          <RuleTable rules={all} choices={choices} canManage={canManage} />
          <p className="text-body-sm text-text-subtle">
            {on} of {mostActive} rules on. A rule can only do what the person it acts for can do.
          </p>
        </>
      )}
      {project.permissions.includes('project.settings') && !project.archived && <CheckNewIssues />}
    </div>
  );
}

/** It isn't a rule, but it is also something Kaj does by itself. */
function CheckNewIssues() {
  const project = useCurrentProject();
  const update = useUpdateProject();
  const toast = useToast();
  const id = useId();
  const turn = (ticketCheck: boolean) => {
    if (update.isPending) return;
    update.mutate(
      { ticketCheck },
      {
        onSuccess: () =>
          toast({ brief: true, title: `The check of new issues is ${ticketCheck ? 'on' : 'off'}` }),
        onError: (error) =>
          toast({ problem: true, title: 'Nothing changed', detail: error.message }),
      },
    );
  };
  return (
    <section aria-label="New issues" className="flex max-w-180 flex-col gap-3">
      <h2 className="text-title-sm">New issues</h2>
      <div className="flex items-center gap-10 rounded-6 border border-line px-4 py-3">
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor={id} className="text-body-md-strong">
            Say what could be clearer
          </label>
          <p id={`${id}-note`} className="text-text-subtle">
            While someone writes an issue, Kaj points out what is missing, such as when it is done.
            It works without AI, and never stops anyone from creating the issue.
          </p>
        </div>
        <Switch
          id={id}
          checked={update.isPending ? update.variables.ticketCheck! : project.ticketCheck}
          onChange={turn}
          aria-describedby={`${id}-note`}
        />
      </div>
    </section>
  );
}

function RuleTable({
  rules,
  choices,
  canManage,
}: {
  rules: Rule[];
  choices: RuleChoices;
  canManage: boolean;
}) {
  const [removing, setRemoving] = useState<Rule | null>(null);
  const order = useOrderRules();
  const toast = useToast();
  const move = (at: number, by: -1 | 1) => {
    const ids = rules.map((rule) => rule.id);
    const [moved] = ids.splice(at, 1);
    ids.splice(at + by, 0, moved!);
    order.mutate(ids, {
      onError: (error) =>
        toast({ problem: true, title: 'The order didn’t change', detail: error.message }),
    });
  };
  return (
    <>
      <Table
        label="Rules"
        head={
          <>
            <Th className="w-18">On</Th>
            <Th>Rule</Th>
            <Th className="w-50">Acts for</Th>
            <Th className="w-55">Last run</Th>
            {canManage && (
              <Th className="w-16">
                <span className="sr-only">Actions</span>
              </Th>
            )}
          </>
        }
      >
        {rules.map((rule, at) => (
          <RuleRow
            key={rule.id}
            rule={rule}
            sentence={sentenceOf(rule, choices)}
            canManage={canManage}
            up={at > 0 ? () => move(at, -1) : null}
            down={at < rules.length - 1 ? () => move(at, 1) : null}
            remove={() => setRemoving(rule)}
          />
        ))}
      </Table>
      {removing && <RemoveRule rule={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}

function RuleRow({
  rule,
  sentence,
  canManage,
  up,
  down,
  remove,
}: {
  rule: Rule;
  sentence: string;
  canManage: boolean;
  up: (() => void) | null;
  down: (() => void) | null;
  remove: () => void;
}) {
  const { workspace, key } = useAddress();
  const navigate = useNavigate();
  const path = rulePath(workspace, key, rule.id);
  return (
    <tr className={rowStyle}>
      <td className="px-4 py-3">
        {canManage ? <RuleSwitch rule={rule} /> : rule.enabled ? 'On' : 'Off'}
      </td>
      <td className="px-4 py-3">
        <Link to={path} className="rounded-4 text-body-md-strong wrap-anywhere hover:underline">
          {rule.name}
        </Link>
        <p className="text-body-sm wrap-anywhere text-text-subtle">{sentence}</p>
        <PausedNote rule={rule} canManage={canManage} />
      </td>
      <td className="px-4 py-3">
        <span className="flex items-center gap-2">
          <Avatar id={rule.actsFor.id} name={rule.actsFor.name} size={20} />
          <span className="truncate" title={rule.actsFor.name}>
            {rule.actsFor.name}
          </span>
        </span>
      </td>
      <td className="px-4 py-3">
        {rule.paused ? (
          <When words={<span className="text-body-md-strong text-orange-600">Paused</span>}>
            {rule.paused.at}
          </When>
        ) : rule.lastRun ? (
          <When words={<ResultWords result={rule.lastRun.result} />}>{rule.lastRun.at}</When>
        ) : (
          <span className="text-text-subtle">Never</span>
        )}
      </td>
      {canManage && (
        <td className="px-4 py-3">
          <Menu
            align="end"
            label={`Actions for ${rule.name}`}
            trigger={<IconButton icon={Ellipsis} label={`Actions for ${rule.name}`} />}
          >
            <MenuItem icon={Pencil} onSelect={() => void navigate(`${path}/edit`)}>
              Edit rule
            </MenuItem>
            <MenuItem icon={ArrowUp} disabled={!up} onSelect={() => up?.()}>
              Move up
            </MenuItem>
            <MenuItem icon={ArrowDown} disabled={!down} onSelect={() => down?.()}>
              Move down
            </MenuItem>
            <MenuDivider />
            <MenuItem icon={Trash2} danger onSelect={remove}>
              Remove rule
            </MenuItem>
          </Menu>
        </td>
      )}
    </tr>
  );
}

const When = ({ words, children: at }: { words: React.ReactNode; children: string }) => (
  <span className="flex flex-wrap items-baseline gap-x-2">
    {words}
    <time dateTime={at} className="text-body-sm text-text-subtle">
      {timeAgo(at)}
    </time>
  </span>
);

export const PausedNote = ({ rule, canManage }: { rule: Rule; canManage: boolean }) =>
  rule.paused && (
    <p className="text-body-sm text-orange-600">
      Paused because {rule.paused.reason}.{canManage && ' If you turn it on, it acts for you.'}
    </p>
  );

/** Works at once. Whoever turns it is the person the rule acts for from then on. */
export function RuleSwitch({ rule }: { rule: Rule }) {
  const update = useUpdateRule();
  const toast = useToast();
  const turn = (enabled: boolean) => {
    if (update.isPending) return;
    update.mutate(
      { id: rule.id, version: rule.version, enabled },
      {
        onSuccess: () => toast({ brief: true, title: `${rule.name} is ${enabled ? 'on' : 'off'}` }),
        onError: (error) =>
          toast({
            problem: true,
            title: `${rule.name} is still ${enabled ? 'off' : 'on'}`,
            detail: error.message,
          }),
      },
    );
  };
  return (
    <Switch
      checked={update.isPending ? update.variables.enabled! : rule.enabled}
      onChange={turn}
      aria-label={rule.name}
    />
  );
}

export function RemoveRule({
  rule,
  onClose,
  onRemoved,
}: {
  rule: Rule;
  onClose: () => void;
  onRemoved?: () => void;
}) {
  const remove = useRemoveRule();
  const toast = useToast();
  return (
    <FormDialog
      open
      title={`Remove ${rule.name}?`}
      description="It stops at once. What it did stays in history, with its name."
      submitLabel="Remove rule"
      onClose={onClose}
      onSubmit={() =>
        remove.mutate(rule.id, {
          onSuccess: () => {
            toast({ title: `${rule.name} removed` });
            onClose();
            onRemoved?.();
          },
        })
      }
      busy={remove.isPending}
      error={remove.error?.message}
    />
  );
}

/** For a project that has rules already. One without shows the same list at once. */
export function ReadyMadePage() {
  const project = useCurrentProject();
  useTitle('Ready-made rules', project.name);
  const rules = useRules();
  if (!project.permissions.includes('automation.manage')) {
    return <RoleNeeded role="project manager" page="Ready-made rules" />;
  }
  if (rules.error && !rules.data) {
    return <LoadProblem error={rules.error} retry={() => void rules.refetch()} />;
  }
  if (!rules.data) return null;
  return (
    <div className="flex flex-col gap-6 px-8 pt-6 pb-8">
      <SettingsSegments />
      <BackToRules />
      <ReadyMadeList choices={rules.data.choices} />
    </div>
  );
}

function ReadyMadeList({ choices }: { choices: RuleChoices }) {
  const base = useRulesBase();
  const navigate = useNavigate();
  return (
    <section aria-label="Ready-made rules" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-body-md-strong">Start with a ready-made rule</h2>
        <p className="text-text-subtle">
          You check it, and choose the statuses, before it is turned on.
        </p>
      </div>
      <ul className="rounded-8 border border-line">
        {readyMade(choices).map(({ name, rule, needsGithub }, at) => (
          <li
            key={name}
            className="flex flex-wrap items-center gap-4 border-b border-line px-4 py-3 last:border-b-0"
          >
            <RuleMark />
            <div className="min-w-50 flex-1">
              <p className="text-body-md-strong">{name}</p>
              <p className="text-body-sm text-text-subtle">
                {sentenceOf(
                  { ...rule, conditions: rule.conditions ?? [] } as Parameters<
                    typeof sentenceOf
                  >[0],
                  choices,
                )}
              </p>
            </div>
            {needsGithub && !choices.github && (
              <span className="text-body-sm text-text-subtle">Needs GitHub</span>
            )}
            <Button
              kind="secondary"
              aria-label={`Set up ${name}`}
              onClick={() => void navigate(`${base}/new?ready=${at}`)}
            >
              Set up
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
