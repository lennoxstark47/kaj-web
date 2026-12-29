import { Check, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { formErrors } from '../../api/errors';
import {
  useAiSettings,
  useUpdateAiSettings,
  useWorkspace,
  type AiChanges,
  type AiSettings,
} from '../../api/queries';
import { Button } from '../../components/button';
import { FormDialog } from '../../components/dialog';
import { Field, TextField } from '../../components/field';
import { LoadProblem } from '../../components/notes';
import { AdminNeeded } from '../../components/role-needed';
import { Select } from '../../components/select';
import { Switch } from '../../components/switch';
import { useToast } from '../../components/toast';
import { dayOf } from '../../time';
import { useTitle } from '../../use-title';
import { WorkspaceSegments } from '../people';
import { monthName, readCents, sayDollars } from './money';

/* Whether AI may be used, and what for, what it costs and what is sent. Screen 45. */

export function AiSettingsPage() {
  const { data: workspace } = useWorkspace();
  useTitle('AI', workspace?.name);
  if (!workspace?.permissions.includes('workspace.integrations')) {
    return <AdminNeeded workspace={workspace} />;
  }
  return <Settings />;
}

type Changing = 'key' | 'turn-on' | 'first' | 'second' | 'limit' | null;

function Settings() {
  const settings = useAiSettings();
  const [changing, setChanging] = useState<Changing>(null);
  if (settings.error && !settings.data) {
    return <LoadProblem error={settings.error} retry={() => void settings.refetch()} />;
  }
  if (!settings.data) return null;
  const { data } = settings;
  const close = () => setChanging(null);
  return (
    <div className="flex flex-col gap-6 p-8">
      <WorkspaceSegments />
      <div className="flex flex-col gap-1">
        <h1 className="text-title-lg">AI</h1>
        <p className="text-text-subtle">
          Used only when someone presses a button for it. Suggestions, and most checks, work without
          AI.
        </p>
      </div>
      <UseAi settings={data} onNoKey={() => setChanging('turn-on')} />
      <OpenRouter settings={data} onChange={setChanging} />
      <Spending settings={data} onChange={() => setChanging('limit')} />
      <WhatLeaves />
      {(changing === 'key' || changing === 'turn-on') && (
        <KeyDialog has={data.key !== null} turnOn={changing === 'turn-on'} onClose={close} />
      )}
      {(changing === 'first' || changing === 'second') && (
        <ModelDialog settings={data} which={changing} onClose={close} />
      )}
      {changing === 'limit' && <LimitDialog settings={data} onClose={close} />}
    </div>
  );
}

function UseAi({ settings, onNoKey }: { settings: AiSettings; onNoKey: () => void }) {
  const id = useId();
  const update = useUpdateAiSettings();
  const toast = useToast();
  const turn = (enabled: boolean) => {
    if (enabled && !settings.key) return onNoKey();
    update.mutate(
      { enabled },
      {
        onSuccess: () => toast({ brief: true, title: `AI is ${enabled ? 'on' : 'off'}` }),
        onError: (error) =>
          toast({ problem: true, title: 'Nothing changed', detail: error.message }),
      },
    );
  };
  return (
    <div className="flex max-w-180 items-center gap-4 rounded-6 border border-line px-4 py-3">
      <div className="flex flex-1 flex-col gap-1">
        <label htmlFor={id} className="text-body-md-strong">
          Use AI
        </label>
        <p id={`${id}-note`} className="text-text-subtle">
          Off until an admin turns it on. Without it, those buttons aren’t shown.
        </p>
      </div>
      <Switch
        id={id}
        checked={update.isPending ? update.variables.enabled! : settings.enabled}
        onChange={turn}
        aria-describedby={`${id}-note`}
      />
    </div>
  );
}

function OpenRouter({
  settings,
  onChange,
}: {
  settings: AiSettings;
  onChange: (what: Changing) => void;
}) {
  const { key, choices, problems } = settings;
  const nameOf = (id: string) => choices.find((model) => model.id === id)?.name ?? id;
  const problemWith = (id: string) => {
    const found = problems.find((one) => one.model === id)?.problem;
    if (!found) return null;
    return found === 'gone'
      ? 'No provider that Kaj may use has this model any more. Choose another.'
      : 'This model costs more than when Kaj chose it.';
  };
  const row = (label: string, value: ReactNode, action: string, what: Changing, about: string) => (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2 last:border-b-0">
      <dt className="w-30 shrink-0 text-text-subtle">{label}</dt>
      <dd className="min-w-40 flex-1">{value}</dd>
      <dd>
        <Button kind="secondary" aria-label={about} onClick={() => onChange(what)}>
          {action}
        </Button>
      </dd>
    </div>
  );
  const model = (which: 'first' | 'second') => {
    const problem = problemWith(settings[which]);
    return (
      <>
        {nameOf(settings[which])}
        {problem && <p className="text-body-sm text-orange-600">{problem}</p>}
      </>
    );
  };
  return (
    <section aria-labelledby="openrouter" className="flex max-w-180 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="openrouter" className="text-title-sm">
          OpenRouter
        </h2>
        <p className="text-text-subtle">
          Kaj sends its questions through your own OpenRouter account, and you pay them directly.
        </p>
      </div>
      <dl className="rounded-6 border border-line">
        {row(
          'Key',
          key
            ? `Saved by ${key.setBy.name}, ${dayOf(key.setAt)}. It can’t be shown again.`
            : 'None yet',
          key ? 'Replace key' : 'Add key',
          'key',
          key ? 'Replace key' : 'Add key',
        )}
        {row('Model', model('first'), 'Change model', 'first', 'Change model')}
        {row(
          'If it fails',
          model('second'),
          'Change model',
          'second',
          'Change model that is asked if the first fails',
        )}
      </dl>
    </section>
  );
}

function Spending({ settings, onChange }: { settings: AiSettings; onChange: () => void }) {
  const { spentThisMonth: spent, monthlyLimitCents: cents } = settings;
  const limit = cents / 100;
  const share = limit === 0 ? 100 : Math.min(100, (spent / limit) * 100);
  const reached = share >= 100;
  return (
    <section aria-labelledby="spending" className="flex max-w-180 flex-col gap-3">
      <h2 id="spending" className="text-title-sm">
        Spending limit
      </h2>
      <div className="flex flex-col gap-3 rounded-6 border border-line p-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 text-body-md-strong">
            {sayDollars(spent)} used in {monthName(settings.month)}
          </p>
          <p className="text-body-sm text-text-subtle">Stops at {sayDollars(limit)} a month</p>
          <Button kind="secondary" onClick={onChange}>
            Change limit
          </Button>
        </div>
        {/* The words above say the same. */}
        <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-bg-neutral">
          <div
            className={reached ? 'h-full bg-chart-over' : 'h-full min-w-0.5 bg-chart-main'}
            style={{ width: `${share}%` }}
            hidden={spent === 0 && !reached}
          />
        </div>
        <p className="text-body-sm text-text-subtle">
          {reached && 'The limit is reached. '}
          At the limit, the AI buttons stop until the 1st. Everything else goes on.
        </p>
      </div>
    </section>
  );
}

function WhatLeaves() {
  const list = (title: string, icon: typeof Check, items: string[]) => {
    const Icon = icon;
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-6 border border-line px-4 py-3">
        <h3 className="text-body-md-strong">{title}</h3>
        <ul className="flex flex-col gap-2 text-text-subtle">
          {items.map((item) => (
            <li key={item} className="flex gap-2">
              <Icon size={16} aria-hidden className="mt-0.5 shrink-0" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    );
  };
  return (
    <section aria-labelledby="leaves" className="flex max-w-180 flex-col gap-3">
      <h2 id="leaves" className="text-title-sm">
        What leaves Kaj
      </h2>
      <div className="flex flex-col gap-3 sm:flex-row">
        {list('Sent to the AI', Check, [
          'The issue’s title and description, for “Write it for me” and “Split it for me”',
          'Its sentences that aren’t in English, for “Check it with AI”',
          'The title and comments of an issue, for “Catch me up”',
          'Sentences of your documents that ask for something, for “Read and draft”',
        ])}
        {list('Never sent', X, [
          'Who did the work, who wrote a comment, and their email addresses',
          'Hours, tries and points',
          'Code',
        ])}
      </div>
      <p className="text-body-sm text-text-subtle">
        If a name is written inside a description, comment or document, it is sent with that text.
        Only companies that keep nothing and learn nothing from it are asked.
      </p>
    </section>
  );
}

/** Saves one change, and says so. */
function useSave(onClose: () => void) {
  const update = useUpdateAiSettings();
  const toast = useToast();
  const save = (change: AiChanges, title: string) =>
    update.mutate(change, {
      onSuccess: () => {
        onClose();
        toast({ title });
      },
    });
  return { update, save };
}

function KeyDialog({
  has,
  turnOn,
  onClose,
}: {
  has: boolean;
  turnOn: boolean;
  onClose: () => void;
}) {
  const [key, setKey] = useState('');
  const { update, save } = useSave(onClose);
  const { fields, form } = formErrors(update.error, ['key']);
  return (
    <FormDialog
      open
      title={has ? 'Replace key' : 'Add key'}
      description="Make a key for Kaj at openrouter.ai, and give it a limit of its own there. In the privacy settings there, choose “ZDR only”, so that no company may keep anything."
      submitLabel={turnOn ? 'Save and turn on' : 'Save key'}
      submitDisabled={key.trim() === ''}
      dirty={key !== ''}
      onClose={onClose}
      onSubmit={() =>
        save(
          { key: key.trim(), ...(turnOn && { enabled: true }) },
          turnOn ? 'Key saved, and AI is on' : 'Key saved',
        )
      }
      busy={update.isPending}
      error={form}
      extra={
        has && (
          <Button
            kind="subtle"
            busy={update.isPending}
            onClick={() => save({ key: null }, 'Key removed, and AI is off')}
          >
            Remove key
          </Button>
        )
      }
    >
      <TextField
        label="Key"
        type="password"
        // Not a password of this site, so no browser should offer to keep it.
        autoComplete="off"
        data-1p-ignore
        spellCheck={false}
        value={key}
        onChange={(event) => setKey(event.target.value)}
        error={fields.key}
        hint="It is encrypted, and can’t be shown again."
      />
    </FormDialog>
  );
}

function ModelDialog({
  settings,
  which,
  onClose,
}: {
  settings: AiSettings;
  which: 'first' | 'second';
  onClose: () => void;
}) {
  const [model, setModel] = useState(settings[which]);
  const { update, save } = useSave(onClose);
  const { fields, form } = formErrors(update.error, ['first', 'second']);
  const other = settings[which === 'first' ? 'second' : 'first'];
  const options = settings.choices
    .filter((choice) => choice.id !== other)
    .map(({ id, name }) => ({ value: id, label: name }));
  return (
    <FormDialog
      open
      title="Change model"
      description={
        which === 'first'
          ? 'It is asked first. All models here have companies that keep nothing.'
          : 'It is asked once if the first one fails. It can’t be the same one.'
      }
      submitLabel="Save"
      submitDisabled={model === settings[which]}
      onClose={onClose}
      onSubmit={() => save({ [which]: model }, 'Model changed')}
      busy={update.isPending}
      error={form}
    >
      <Field label="Model" error={fields[which]}>
        {(control) => <Select {...control} value={model} options={options} onChange={setModel} />}
      </Field>
    </FormDialog>
  );
}

function LimitDialog({ settings, onClose }: { settings: AiSettings; onClose: () => void }) {
  const [text, setText] = useState((settings.monthlyLimitCents / 100).toFixed(2));
  const [tried, setTried] = useState(false);
  const { update, save } = useSave(onClose);
  const { fields, form } = formErrors(update.error, ['monthlyLimitCents']);
  const cents = readCents(text);
  return (
    <FormDialog
      open
      title="Change limit"
      description="For everyone in this workspace together, in US dollars. A month begins on the 1st."
      submitLabel="Save"
      onClose={onClose}
      onSubmit={() => {
        setTried(true);
        if (cents !== undefined) save({ monthlyLimitCents: cents }, 'Limit changed');
      }}
      busy={update.isPending}
      error={form}
    >
      <TextField
        label="Dollars a month"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        onChange={(event) => setText(event.target.value)}
        error={
          tried && cents === undefined
            ? 'Enter an amount from 0 to 1,000, such as 5.00'
            : fields.monthlyLimitCents
        }
      />
    </FormDialog>
  );
}
