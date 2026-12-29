import { Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import {
  useCreateRule,
  useRules,
  useUpdateRule,
  type Rule,
  type RuleChoices,
} from '../../api/queries';
import { Button, IconButton } from '../../components/button';
import { controlStyle, TextField } from '../../components/field';
import { ErrorNote, LoadProblem } from '../../components/notes';
import { RoleNeeded } from '../../components/role-needed';
import { Select } from '../../components/select';
import { useToast } from '../../components/toast';
import { useTitle } from '../../use-title';
import { NotFound } from '../not-found';
import { useCurrentProject } from '../project';
import { SettingsSegments } from '../time-settings';
import {
  actionKinds,
  actionValues,
  any,
  bodyOf,
  comparisons,
  conditionFields,
  conditionValues,
  draftOf,
  emptyDraft,
  missingIn,
  most,
  newAction,
  newCondition,
  ruleFields,
  startsFromPull,
  triggerKinds,
  type Draft,
  type DraftAction,
  type DraftCondition,
  type Problem,
} from './draft';
import { BackToRules, useRulesBase } from './index';
import { readyMade } from './ready-made';

/** Writing a rule: a new one, a ready-made one to check, or one that exists. */
export function EditRulePage() {
  const project = useCurrentProject();
  const { rule: id } = useParams();
  const [search] = useSearchParams();
  const rules = useRules();
  useTitle(id ? 'Edit rule' : 'New rule', project.name);
  if (!project.permissions.includes('automation.manage')) {
    return <RoleNeeded role="project manager" page="this page" />;
  }
  if (rules.error && !rules.data) {
    return <LoadProblem error={rules.error} retry={() => void rules.refetch()} />;
  }
  if (!rules.data) return null;
  const { choices } = rules.data;
  const rule = rules.data.rules.find((one) => one.id === id);
  if (id && !rule) return <NotFound what="rule" />;
  const ready = search.get('ready');
  const template = ready === null ? undefined : readyMade(choices)[Number(ready)];
  return (
    <div className="flex flex-col gap-6 px-8 pt-6 pb-8">
      <SettingsSegments />
      <BackToRules />
      <RuleForm
        key={id ?? ready}
        rule={rule}
        start={rule ? draftOf(rule) : template ? draftOf(template.rule) : emptyDraft()}
        choices={choices}
      />
    </div>
  );
}

function RuleForm({
  rule,
  start,
  choices,
}: {
  rule: Rule | undefined;
  start: Draft;
  choices: RuleChoices;
}) {
  const [draft, setDraft] = useState(start);
  // The version it was opened with, so that someone else's change in the meantime isn't lost.
  const [version] = useState(rule?.version);
  const [asked, setAsked] = useState(false);
  const create = useCreateRule();
  const update = useUpdateRule();
  const navigate = useNavigate();
  const base = useRulesBase();
  const toast = useToast();
  const added = useRef<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const saving = rule ? update : create;
  const missing = missingIn(draft, choices);
  const shown = asked ? missing : {};
  const { trigger, conditions, actions } = draft;

  // A part that was just added gets the focus, so it can be filled in at once.
  useEffect(() => {
    if (!added.current) return;
    form.current?.querySelector<HTMLElement>(`#${added.current} [role="combobox"]`)?.focus();
    added.current = null;
  });

  const change = (next: Partial<Draft>) => {
    if (saving.error) saving.reset();
    setDraft((now) => ({ ...now, ...next }));
  };
  const changeTrigger = (next: Partial<Draft['trigger']>) =>
    change({ trigger: { ...trigger, ...next } });
  const changeCondition = (place: string, next: DraftCondition) =>
    change({ conditions: conditions.map((one) => (one.place === place ? next : one)) });
  const changeAction = (place: string, next: DraftAction) =>
    change({ actions: actions.map((one) => (one.place === place ? next : one)) });
  /** Focus must not fall to the top of the page when the button that had it goes. */
  const focusOn = (button: 'condition' | 'action') =>
    form.current?.querySelector<HTMLElement>(`[data-add="${button}"]`)?.focus();

  const save = (enabled: boolean) => {
    if (saving.isPending) return;
    setAsked(true);
    if (Object.keys(missing).length > 0) {
      const [first] = Object.keys(missing) as Problem[];
      form.current?.querySelector<HTMLElement>(`[data-part="${first}"]`)?.scrollIntoView({
        block: 'nearest',
      });
      return;
    }
    const body = { ...bodyOf(draft), enabled };
    const done = {
      onSuccess: ({ name }: Rule) => {
        toast({ title: `${name} saved`, detail: enabled ? 'It is on.' : 'It is off.' });
        void navigate(base);
      },
    };
    if (rule) update.mutate({ id: rule.id, version: version!, ...body }, done);
    else create.mutate(body, done);
  };

  const statuses = choices.statuses.map(({ id, name }) => ({ value: id, label: name }));
  const anyStatus = [{ value: any, label: 'Any status' }, ...statuses];
  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        save(rule?.enabled ?? true);
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-title-sm">{rule ? 'Edit rule' : 'New rule'}</h2>
        <p className="text-text-subtle">Choose what starts it, when it applies and what it does.</p>
      </div>
      <div data-part="name" className="max-w-90">
        <TextField
          label="Name"
          autoComplete="off"
          maxLength={80}
          value={draft.name}
          onChange={(event) => change({ name: event.target.value })}
          error={shown.name}
        />
      </div>

      <div className="max-w-190 rounded-8 border border-line">
        <Part name="When">
          <Row>
            <Select
              look="compact"
              aria-label="What starts it"
              value={trigger.kind}
              options={triggerKinds}
              onChange={(kind) => changeTrigger({ kind })}
            />
            {trigger.kind === 'status' && (
              <>
                <span className="text-text-subtle">from</span>
                <Select
                  look="compact"
                  aria-label="From status"
                  value={trigger.from}
                  options={anyStatus}
                  onChange={(from) => changeTrigger({ from })}
                />
                <span className="text-text-subtle">to</span>
                <Select
                  look="compact"
                  aria-label="To status"
                  value={trigger.to}
                  options={anyStatus}
                  onChange={(to) => changeTrigger({ to })}
                />
              </>
            )}
            {trigger.kind === 'field' && (
              <Select
                look="compact"
                aria-label="Which field"
                value={trigger.field}
                options={ruleFields}
                onChange={(field) => changeTrigger({ field })}
              />
            )}
            {(trigger.kind === 'pull_opened' || trigger.kind === 'pull_merged') && (
              <>
                <span className="text-text-subtle">into</span>
                <input
                  aria-label="Branch it goes into"
                  placeholder="any branch"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={200}
                  value={trigger.branch}
                  onChange={(event) => changeTrigger({ branch: event.target.value })}
                  className={`${controlStyle} h-8! w-40! placeholder:text-text-subtlest`}
                />
              </>
            )}
          </Row>
          {trigger.kind === 'pull_merged' && (
            <Row>
              <Select
                look="compact"
                aria-label="How many must be merged"
                value={trigger.every}
                options={[
                  { value: 'every', label: 'Every linked pull request' },
                  { value: 'this', label: 'This pull request' },
                ]}
                onChange={(every) => changeTrigger({ every })}
              />
              <span className="text-text-subtle">
                {trigger.every === 'every' ? 'is merged or closed' : 'is merged'}
              </span>
            </Row>
          )}
          {startsFromPull(trigger.kind) && (
            <Hint>
              {!choices.github && 'This project doesn’t use a GitHub repository yet. '}
              {trigger.kind !== 'checks_failed' &&
                'A branch such as main, or release/* for all that begin with it. '}
              Pull requests from forks never start a rule.
            </Hint>
          )}
        </Part>

        <Part name="If" part="conditions" error={shown.conditions}>
          {conditions.map((condition, at) => {
            const name = `Condition ${at + 1}`;
            return (
              <Row key={condition.place} id={condition.place} label={name}>
                <Select
                  look="compact"
                  aria-label={`${name}: what`}
                  value={condition.field}
                  options={conditionFields}
                  onChange={(field) =>
                    changeCondition(condition.place, {
                      ...newCondition(field, choices),
                      place: condition.place,
                    })
                  }
                />
                <Select
                  look="compact"
                  aria-label={`${name}: is or is not`}
                  value={condition.is}
                  options={comparisons(condition.field)}
                  onChange={(is) => changeCondition(condition.place, { ...condition, is })}
                />
                {condition.is !== 'empty' && (
                  <Select
                    look="compact"
                    aria-label={`${name}: value`}
                    placeholder="Choose"
                    value={condition.value}
                    options={conditionValues(condition.field, choices)}
                    onChange={(value) => changeCondition(condition.place, { ...condition, value })}
                  />
                )}
                <IconButton
                  icon={X}
                  label={`Remove condition ${at + 1}`}
                  onClick={() => {
                    change({ conditions: conditions.filter((one) => one !== condition) });
                    focusOn('condition');
                  }}
                />
              </Row>
            );
          })}
          <AddButton
            what="condition"
            full={conditions.length >= most}
            onAdd={() => {
              const next = newCondition('type', choices);
              added.current = next.place;
              change({ conditions: [...conditions, next] });
            }}
          />
        </Part>

        <Part name="Then" part="actions" error={shown.actions}>
          {actions.map((action, at) => {
            const name = `Action ${at + 1}`;
            const values = actionValues(action.kind, choices);
            return (
              <div key={action.place} id={action.place} className="flex flex-col gap-2">
                <Row label={name}>
                  <Select
                    look="compact"
                    aria-label={`${name}: what`}
                    value={action.kind}
                    options={actionKinds}
                    onChange={(kind) => changeAction(action.place, { ...action, kind, value: '' })}
                  />
                  {action.kind !== 'comment' && (
                    <>
                      {['status', 'assign', 'priority', 'sprint'].includes(action.kind) && (
                        <span className="text-text-subtle">to</span>
                      )}
                      <Select
                        look="compact"
                        aria-label={`${name}: value`}
                        placeholder="Choose"
                        value={action.value}
                        options={values}
                        onChange={(value) => changeAction(action.place, { ...action, value })}
                      />
                    </>
                  )}
                  <IconButton
                    icon={X}
                    label={`Remove action ${at + 1}`}
                    onClick={() => {
                      change({ actions: actions.filter((one) => one !== action) });
                      focusOn('action');
                    }}
                  />
                </Row>
                {values.length === 0 && action.kind !== 'comment' && (
                  <Hint>This project has no labels yet. Add one to an issue first.</Hint>
                )}
                {action.kind === 'comment' && (
                  <>
                    <textarea
                      rows={1}
                      aria-label={`${name}: comment`}
                      maxLength={2000}
                      value={action.value}
                      onChange={(event) =>
                        changeAction(action.place, { ...action, value: event.target.value })
                      }
                      className={`${controlStyle} field-sizing-content h-auto max-h-60 min-h-9 resize-none py-[7px]`}
                    />
                    <Hint>
                      {startsFromPull(trigger.kind)
                        ? '{pull request} becomes its number, and {issue} the issue’s key.'
                        : '{issue} becomes the issue’s key.'}
                    </Hint>
                  </>
                )}
              </div>
            );
          })}
          <AddButton
            what="action"
            full={actions.length >= most}
            onAdd={() => {
              const next = newAction('status');
              added.current = next.place;
              change({ actions: [...actions, next] });
            }}
          />
        </Part>
      </div>

      {saving.error && <ErrorNote>{saving.error.message}</ErrorNote>}
      <div className="flex flex-wrap items-center gap-2">
        {rule?.enabled ? (
          <Button type="submit" busy={saving.isPending}>
            Save changes
          </Button>
        ) : (
          <>
            <Button busy={saving.isPending} onClick={() => save(true)}>
              {rule ? 'Save and turn on' : 'Turn on rule'}
            </Button>
            <Button kind="secondary" busy={saving.isPending} onClick={() => save(false)}>
              Save, turned off
            </Button>
          </>
        )}
        <p className="pl-2 text-body-sm text-text-subtle">
          It acts for you, and can only do what you can do. Issues that changed earlier stay as they
          are.
        </p>
      </div>
    </form>
  );
}

function Part({
  name,
  part,
  error,
  children,
}: {
  name: string;
  part?: Problem;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <fieldset
      data-part={part}
      className="flex min-w-0 flex-wrap gap-4 border-b border-line p-4 last:border-b-0"
    >
      <legend className="float-left w-14 pt-1.5 text-body-md-strong">{name}</legend>
      <div className="flex min-w-0 flex-1 basis-80 flex-col gap-2">
        {children}
        {error && (
          <p role="alert" className="text-body-sm-strong text-red-600">
            {error}
          </p>
        )}
      </div>
    </fieldset>
  );
}

const Row = ({ id, label, children }: { id?: string; label?: string; children: ReactNode }) => (
  <div
    id={id}
    {...(label ? { role: 'group', 'aria-label': label } : {})}
    className="flex min-w-0 flex-wrap items-center gap-2"
  >
    {children}
  </div>
);
const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-body-sm text-text-subtle">{children}</p>
);
const AddButton = ({
  what,
  full,
  onAdd,
}: {
  what: 'condition' | 'action';
  full: boolean;
  onAdd: () => void;
}) =>
  full ? (
    <Hint>
      {most} {what}s is the most in one rule.
    </Hint>
  ) : (
    <Button kind="subtle" icon={Plus} data-add={what} className="self-start" onClick={onAdd}>
      Add {what}
    </Button>
  );
