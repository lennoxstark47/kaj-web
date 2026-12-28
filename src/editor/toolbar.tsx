import { useEditorState, type Editor } from '@tiptap/react';
import clsx from 'clsx';
import {
  Bold,
  ChevronDown,
  Code,
  Image,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  SquareCode,
  Strikethrough,
  Table,
  type LucideIcon,
} from 'lucide-react';
import { Toolbar as Radix } from 'radix-ui';
import type { ReactNode } from 'react';
import { Menu, MenuDivider, MenuItem } from '../components/menu';
import { listNow, toggleList } from './behaviour';

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
/** "⌘⇧8" or "Ctrl+Shift+8" */
const keysFor = (keys: string) =>
  isMac
    ? keys.replace('Mod+', '⌘').replace('Alt+', '⌥').replace('Shift+', '⇧')
    : keys.replace('Mod', 'Ctrl');

const look =
  'inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-4 text-text-subtle hover:bg-bg-neutral disabled:bg-transparent disabled:text-line-strong';
/** The selection in the text has to stay when a button is pressed. */
const keepSelection = {
  onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
};

type ToolProps = {
  icon: LucideIcon;
  label: string;
  keys?: string;
  on?: boolean;
  disabled?: boolean;
  onPress: () => void;
};
function Tool({ icon: Icon, label, keys, on, disabled = false, onPress }: ToolProps) {
  return (
    <Radix.Button
      type="button"
      aria-label={label}
      title={keys ? `${label} (${keysFor(keys)})` : label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onPress}
      {...keepSelection}
      className={clsx(look, 'w-7', on && 'bg-brand-100 text-brand-700!')}
    >
      <Icon size={16} aria-hidden />
    </Radix.Button>
  );
}
const Divider = () => <Radix.Separator className="mx-0.5 h-4 w-px shrink-0 bg-line" />;

const styles = ['Normal text', 'Heading 1', 'Heading 2', 'Heading 3', 'Heading 4'];

export function Toolbar({
  label,
  editor,
  source,
  onLink,
  onFiles,
  children,
}: {
  label: string;
  editor: Editor;
  /** The Markdown itself is shown, so only the way back works. */
  source: boolean;
  onLink: () => void;
  /** Empty where files can't be added. */
  onFiles: (() => void) | null;
  children: ReactNode;
}) {
  const now = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      strike: editor.isActive('strike'),
      code: editor.isActive('code'),
      link: editor.isActive('link'),
      quote: editor.isActive('blockquote'),
      block: editor.isActive('codeBlock'),
      plain: editor.isActive('codeBlock') || editor.isActive('raw'),
      table: editor.isActive('table'),
      list: listNow(editor),
      level: (editor.getAttributes('heading').level as number | undefined) ?? 0,
      row: editor.can().deleteRow(),
      column: editor.can().deleteColumn(),
    }),
  });
  const run = () => editor.chain().focus();
  // Code has no form, and a table no blocks.
  const noText = source || now.plain;
  const noBlock = source || now.table;
  const back = () => editor.commands.focus();
  return (
    <Radix.Root
      aria-label={`${label}, format`}
      className="flex flex-wrap items-center border-b border-line px-1.5 py-1"
    >
      <Menu
        label="Text style"
        onClosed={back}
        trigger={
          <Radix.Button
            type="button"
            aria-label={`Text style: ${styles[now.level] ?? `Heading ${now.level}`}`}
            title="Text style"
            disabled={noText || noBlock}
            {...keepSelection}
            className={clsx(
              look,
              'w-28 justify-between! px-2 text-body-sm-strong whitespace-nowrap',
            )}
          >
            {styles[now.level] ?? `Heading ${now.level}`}
            <ChevronDown size={14} aria-hidden />
          </Radix.Button>
        }
      >
        {styles.map((name, level) => (
          <MenuItem
            key={name}
            aria-current={now.level === level || undefined}
            className="justify-between"
            onSelect={() =>
              level === 0
                ? run().setParagraph().run()
                : run()
                    .setHeading({ level: level as 1 })
                    .run()
            }
          >
            <span
              className={
                [
                  '',
                  'text-title-md',
                  'text-title-sm',
                  'text-body-md-strong',
                  'text-body-sm-strong',
                ][level]
              }
            >
              {name}
            </span>
            <span aria-hidden className="text-body-sm text-text-subtlest">
              {keysFor(`Mod+Alt+${level}`)}
            </span>
          </MenuItem>
        ))}
      </Menu>
      <Divider />
      <Tool
        icon={Bold}
        label="Bold"
        keys="Mod+B"
        on={now.bold}
        disabled={noText}
        onPress={() => run().toggleBold().run()}
      />
      <Tool
        icon={Italic}
        label="Italic"
        keys="Mod+I"
        on={now.italic}
        disabled={noText}
        onPress={() => run().toggleItalic().run()}
      />
      <Tool
        icon={Strikethrough}
        label="Strikethrough"
        keys="Mod+Shift+S"
        on={now.strike}
        disabled={noText}
        onPress={() => run().toggleStrike().run()}
      />
      <Tool
        icon={Code}
        label="Code"
        keys="Mod+E"
        on={now.code}
        disabled={noText}
        onPress={() => run().toggleCode().run()}
      />
      <Divider />
      <Tool
        icon={List}
        label="Bulleted list"
        keys="Mod+Shift+8"
        on={now.list === 'bullet'}
        disabled={noText || noBlock}
        onPress={() => {
          back();
          toggleList(editor, 'bullet');
        }}
      />
      <Tool
        icon={ListOrdered}
        label="Numbered list"
        keys="Mod+Shift+7"
        on={now.list === 'ordered'}
        disabled={noText || noBlock}
        onPress={() => {
          back();
          toggleList(editor, 'ordered');
        }}
      />
      <Tool
        icon={ListChecks}
        label="Checklist"
        keys="Mod+Shift+9"
        on={now.list === 'check'}
        disabled={noText || noBlock}
        onPress={() => {
          back();
          toggleList(editor, 'check');
        }}
      />
      <Divider />
      <Tool
        icon={Link}
        label="Link"
        keys="Mod+K"
        on={now.link}
        disabled={noText}
        onPress={onLink}
      />
      {onFiles && (
        <Tool icon={Image} label="Add an image or file" disabled={noText} onPress={onFiles} />
      )}
      {now.table && !source ? (
        <Menu
          label="Table"
          onClosed={back}
          trigger={
            <Radix.Button
              type="button"
              aria-label="Table"
              title="Table"
              {...keepSelection}
              className={clsx(look, 'bg-brand-100 px-1.5 text-brand-700!')}
            >
              <Table size={16} aria-hidden />
              <ChevronDown size={14} aria-hidden />
            </Radix.Button>
          }
        >
          <MenuItem onSelect={() => run().addRowBefore().run()}>Add row above</MenuItem>
          <MenuItem onSelect={() => run().addRowAfter().run()}>Add row below</MenuItem>
          <MenuItem onSelect={() => run().addColumnBefore().run()}>Add column on the left</MenuItem>
          <MenuItem onSelect={() => run().addColumnAfter().run()}>Add column on the right</MenuItem>
          <MenuDivider />
          <MenuItem disabled={!now.row} onSelect={() => run().deleteRow().run()}>
            Delete row
          </MenuItem>
          <MenuItem disabled={!now.column} onSelect={() => run().deleteColumn().run()}>
            Delete column
          </MenuItem>
          <MenuItem onSelect={() => run().deleteTable().run()}>Delete table</MenuItem>
        </Menu>
      ) : (
        <Tool
          icon={Table}
          label="Table"
          disabled={noText}
          onPress={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        />
      )}
      <Tool
        icon={Quote}
        label="Quote"
        keys="Mod+Shift+B"
        on={now.quote}
        disabled={noText || noBlock}
        onPress={() => run().toggleBlockquote().run()}
      />
      <Tool
        icon={SquareCode}
        label="Code block"
        keys="Mod+Alt+C"
        on={now.block}
        disabled={noBlock}
        onPress={() => run().toggleCodeBlock().run()}
      />
      <Tool
        icon={Minus}
        label="Divider"
        disabled={noText || noBlock}
        onPress={() => run().setHorizontalRule().run()}
      />
      {children}
    </Radix.Root>
  );
}
export const toolLook = look;
/** One more in the same row, reached with the arrow keys like the others. */
export const ToolbarButton = Radix.Button;
