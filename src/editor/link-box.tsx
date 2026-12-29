import type { Editor } from '@tiptap/react';
import { Popover as Radix } from 'radix-ui';
import { useState } from 'react';
import { Button } from '../components/button';
import { TextField } from '../components/field';

/** "example.com" is meant as a page, and "a@b.com" as someone to write to. */
export function readAddress(text: string): string | null {
  const plain = text.trim();
  if (!plain || /\s/.test(plain)) return null;
  if (/^(?:https?:\/\/.|mailto:.)/i.test(plain) || plain.startsWith('kajfile:')) return plain;
  if (/^[^@/:]+@[^@/:]+\.[^@/:]+$/.test(plain)) return `mailto:${plain}`;
  // Another scheme, such as javascript:, is not for links.
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(plain)) return null;
  return /^[^/]+\.[^/.]+/.test(plain) ? `https://${plain}` : null;
}

/** Adds, changes or removes the link at the cursor. It opens where the text is. */
export function LinkBox({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [start] = useState(() => {
    editor.chain().extendMarkRange('link').run();
    const { from, to, empty } = editor.state.selection;
    const place = editor.view.coordsAtPos(from);
    return {
      text: editor.state.doc.textBetween(from, to, ' '),
      href: (editor.getAttributes('link').href as string | undefined) ?? '',
      from,
      to,
      empty,
      rect: () => new DOMRect(place.left, place.top, 0, place.bottom - place.top),
    };
  });
  const [href, setHref] = useState(start.href);
  const [text, setText] = useState(start.text);
  const [problem, setProblem] = useState<string>();
  const save = () => {
    const address = readAddress(href);
    if (!address) return setProblem('Enter an address, such as https://example.com');
    const chain = editor.chain().setTextSelection({ from: start.from, to: start.to });
    if (!start.empty && text === start.text) {
      // The cursor goes behind the words. While they are selected, unsetMark would take the link off.
      chain.setLink({ href: address }).setTextSelection(start.to).run();
    } else {
      const said = text.trim() || address;
      chain
        .insertContent({
          type: 'text',
          text: said,
          marks: [{ type: 'link', attrs: { href: address } }],
        })
        .run();
    }
    editor.commands.unsetMark('link');
    onClose();
  };
  return (
    <Radix.Root open onOpenChange={(open) => !open && onClose()}>
      <Radix.Anchor virtualRef={{ current: { getBoundingClientRect: start.rect } }} />
      <Radix.Portal>
        <Radix.Content
          data-editor-part
          aria-label="Link"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor.commands.focus();
          }}
          // It is inside another form, which must not be sent by this one.
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || (event.target as HTMLElement).tagName !== 'INPUT') return;
            event.preventDefault();
            event.stopPropagation();
            save();
          }}
          className="z-50 flex w-80 flex-col gap-3 rounded-8 bg-bg-raised p-4 shadow-overlay focus-visible:shadow-overlay"
        >
          <TextField
            label="Address"
            autoComplete="off"
            inputMode="url"
            value={href}
            error={problem}
            onChange={(event) => setHref(event.target.value)}
          />
          <TextField
            label="Text"
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="flex gap-2">
            <Button onClick={save}>{start.href ? 'Save link' : 'Add link'}</Button>
            {start.href && (
              <Button
                kind="subtle"
                onClick={() => {
                  editor
                    .chain()
                    .setTextSelection({ from: start.from, to: start.to })
                    .unsetLink()
                    .run();
                  onClose();
                }}
              >
                Remove link
              </Button>
            )}
          </div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
