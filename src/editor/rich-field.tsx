import type { Editor, Extensions } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, ReactNodeViewRenderer, useEditor } from '@tiptap/react';
import clsx from 'clsx';
import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { nameOf } from '../api/files';
import type { Attachment } from '../api/queries';
import { useFileChooser } from '../components/attachments';
import { findWord } from '../components/find-word';
import type { MarkdownFieldProps, MarkdownHandle } from '../components/markdown-field';
import { PlainField } from '../components/plain-field';
import { behaviour, itemView } from './behaviour';
import { ImageView } from './image-view';
import { LinkBox } from './link-box';
import { cleanHtml, prefersText, textToSlice } from './paste';
import { content } from './schema';
import { arrived, isSafe, open, underway, writeMarkdown, type Opened } from './to-markdown';
import { Toolbar, ToolbarButton, toolLook } from './toolbar';

let places = 0;

const textOf = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent.trim();

/** Every list item and picture as the editor shows them. */
const withViews: Extensions = content.map((one) => {
  if (one.name === 'listItem') {
    return one.extend({
      addNodeView:
        () =>
        ({
          node,
          view,
          getPos,
        }: {
          node: never;
          view: EditorView;
          getPos: () => number | undefined;
        }) =>
          itemView(node, view, getPos),
    });
  }
  if (one.name === 'image')
    return one.extend({ addNodeView: () => ReactNodeViewRenderer(ImageView) });
  return one;
}) as Extensions;

/** What the editor calls. It is made once, so it always asks for the latest of these. */
type Now = {
  onChange: (value: string) => void;
  onSubmit: (() => void) | undefined;
  onLink: () => void;
  upload: MarkdownFieldProps['upload'];
  say: (problem: string) => void;
};

export default function RichField(props: MarkdownFieldProps) {
  const {
    label,
    value,
    onChange,
    error,
    autoFocus,
    tall,
    brief,
    onBlur,
    onSubmit,
    handle,
    upload,
  } = props;
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const plain = useRef<MarkdownHandle>(null);
  const [linking, setLinking] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [used, setUsed] = useState(Boolean(autoFocus) || value !== '');

  const now = useRef<Now>({ onChange, onSubmit, onLink: () => undefined, upload, say: setProblem });
  useEffect(() => {
    now.current = { onChange, onSubmit, onLink: () => setLinking(true), upload, say: setProblem };
  }, [onChange, onSubmit, upload]);
  /** What the text was, and what was said about it last. Anything else came from outside. */
  const opened = useRef<Opened>(null);
  const said = useRef(value);
  const loaded = useRef<Editor>(null);

  const extensions = useMemo(
    () => [
      ...withViews,
      // eslint-disable-next-line react-hooks/refs -- only read once a key is pressed
      behaviour({ submit: () => now.current.onSubmit?.(), link: () => now.current.onLink() }),
      Placeholder.configure({ placeholder: brief ? label : '', showOnlyWhenEditable: true }),
    ],
    [brief, label],
  );

  const emit = (editor: Editor) => {
    if (!opened.current) return;
    const text = writeMarkdown(editor.state.doc, opened.current);
    if (text === said.current) return;
    said.current = text;
    now.current.onChange(text);
  };

  /** Takes the place of each file in the text, once it is there or didn't make it. */
  const settle = (editor: Editor, src: string, file: Attachment | null) => {
    if (file) arrived.set(src, `kajfile:${file.id}`);
    if (editor.isDestroyed) return;
    const { tr, schema } = editor.state;
    const found: { pos: number; size: number }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.attrs.src === src) found.push({ pos, size: node.nodeSize });
    });
    for (const { pos, size } of found.reverse()) {
      if (!file) tr.delete(pos, pos + size);
      else if (file.image) {
        tr.setNodeMarkup(pos, undefined, {
          src: `kajfile:${file.id}`,
          alt: file.name,
          title: null,
        });
      } else {
        const link = schema.marks.link!.create({ href: `kajfile:${file.id}` });
        tr.replaceWith(pos, pos + size, schema.text(file.name, [link]));
      }
    }
    editor.view.dispatch(tr.setMeta('addToHistory', false));
    emit(editor);
  };
  const begin = (editor: Editor, file: File) => {
    const src = `${underway}${(places += 1)}`;
    // After the place is in the text, so that it is found when a small file is there at once.
    queueMicrotask(() => {
      now.current.upload!(file).then(
        (added) => settle(editor, src, added),
        (reason: Error) => {
          settle(editor, src, null);
          now.current.say(`${nameOf(file)} wasn’t added. ${reason.message}`);
        },
      );
    });
    return src;
  };
  const insertFiles = (editor: Editor, files: File[], pos?: number) => {
    if (!now.current.upload) return now.current.say('Files can’t be added here.');
    now.current.say('');
    const pictures = files.map((file) => ({
      type: 'image',
      attrs: { src: begin(editor, file), alt: nameOf(file) },
    }));
    const at = pos ?? editor.state.selection.from;
    const place = editor.state.doc.resolve(at);
    const { type, content } = place.parent;
    const chain = editor.chain().focus();
    if (type.name !== 'paragraph' && type.name !== 'heading' && type.inlineContent) return;
    if (content.size === 0 || editor.isActive('table')) {
      chain.insertContentAt(pos ?? editor.state.selection, pictures).run();
      return;
    }
    // Each on a line of its own, and then a place to go on.
    const lines = pictures.map((picture) => ({ type: 'paragraph', content: [picture] }));
    const atEnd = place.parentOffset === content.size;
    chain
      .insertContentAt(pos ?? editor.state.selection, [
        ...lines,
        ...(atEnd ? [{ type: 'paragraph' }] : []),
      ])
      .run();
  };

  const editor = useEditor({
    extensions,
    autofocus: autoFocus ? 'start' : false,
    // Its few rules are in styles.css, with Kaj's own colours.
    injectCSS: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': id,
        class: clsx(
          'kaj-text px-3 outline-none focus-visible:shadow-none',
          brief ? 'min-h-9.5 py-[9px]' : tall ? 'min-h-50 py-2' : 'min-h-22 py-2',
        ),
      },
    },
    onUpdate: ({ editor }) => emit(editor),
  });
  const [safe, setSafe] = useState(true);
  const [wantsSource, setWantsSource] = useState(false);
  const source = wantsSource || !safe;

  // The first text, and any that comes from outside later, such as nothing after a comment was sent.
  useEffect(() => {
    // React may throw an editor away and make another one, which has to read the text again.
    if (editor.isDestroyed) return;
    const first = loaded.current !== editor;
    if (!first && value === said.current) return;
    loaded.current = editor;
    const next = open(editor.schema, value);
    opened.current = next;
    said.current = value;
    setSafe(isSafe(next));
    const { tr } = editor.state;
    tr.replaceWith(0, tr.doc.content.size, next.doc.content);
    editor.view.dispatch(tr.setMeta('addToHistory', false).setMeta('preventUpdate', true));
    if (!first && editor.isFocused) editor.commands.focus('end');
    // Replacing the text may have made new nodes, and the old ones are what is compared with.
    let at = 0;
    for (const block of next.blocks) {
      block.nodes = block.nodes.map(() => editor.state.doc.child(at++));
    }
  }, [editor, value]);

  useEffect(() => {
    if (editor.isDestroyed) return;
    editor.setOptions({
      editorProps: {
        ...editor.options.editorProps,
        transformPastedHTML: (html) => {
          const { upload } = now.current;
          const cleaned = cleanHtml(html, upload ? (file) => begin(editor, file) : null);
          now.current.say(
            cleaned.lost === 0
              ? ''
              : `${cleaned.lost === 1 ? 'A picture' : `${cleaned.lost} pictures`} didn’t come along. Copy each by itself, or drop the file here.`,
          );
          return cleaned.html;
        },
        clipboardTextParser: (text, _context, asItIs) => textToSlice(editor.schema, text, asItIs),
        handlePaste: (view, event) => {
          const data = event.clipboardData;
          if (!data || view.state.selection.$from.parent.type.spec.code) return false;
          const [html, text] = [data.getData('text/html'), data.getData('text/plain')];
          const files = [...data.files];
          // Word and Excel send a picture of the text along with it. The text is what is meant.
          if (files.length > 0 && (html === '' || textOf(html) === '')) {
            insertFiles(editor, files);
            return true;
          }
          // An address on selected words makes them a link. Tiptap does that.
          if (!prefersText(html, text) || /^\S+$/.test(text.trim())) return false;
          view.dispatch(
            view.state.tr
              .replaceSelection(textToSlice(editor.schema, text))
              .scrollIntoView()
              .setMeta('paste', true),
          );
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          const files = [...(event.dataTransfer?.files ?? [])];
          if (moved || files.length === 0) return false;
          event.preventDefault();
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          insertFiles(editor, files, pos);
          return true;
        },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- these only use refs and the editor
  }, [editor]);

  const note = error ?? (problem || undefined);
  useEffect(() => {
    if (editor.isDestroyed) return;
    const { dom } = editor.view;
    if (error) dom.setAttribute('aria-invalid', 'true');
    else dom.removeAttribute('aria-invalid');
    if (note) dom.setAttribute('aria-describedby', `${id}-note`);
    else dom.removeAttribute('aria-describedby');
  }, [editor, error, note, id]);

  /** At once. Tiptap waits a moment, and what is typed in it would be lost. */
  const goThere = () => editor.view.focus();
  useImperativeHandle(handle, () => ({
    add: (lines) => {
      if (source) return plain.current?.add(lines);
      const all = lines.split('\n').map((line) => (line.endsWith(':') ? `${line} ` : line));
      const { doc } = editor.state;
      // Empty lines at the end are only places to type.
      let end = doc.content.size;
      for (let index = doc.childCount - 1; index >= 0; index -= 1) {
        const node = doc.child(index);
        if (node.type.name !== 'paragraph' || node.childCount > 0) break;
        end -= node.nodeSize;
      }
      const paragraphs = all.map((text) => ({
        type: 'paragraph',
        content: [{ type: 'text', text }],
      }));
      editor
        .chain()
        .insertContentAt({ from: end, to: doc.content.size }, paragraphs, {
          parseOptions: { preserveWhitespace: 'full' },
        })
        .setTextSelection(end + 1 + all[0]!.length)
        .scrollIntoView()
        .run();
      goThere();
    },
    show: (words) => {
      if (source) return plain.current?.show(words) ?? false;
      let found: { from: number; to: number } | null = null;
      editor.state.doc.descendants((node, pos) => {
        if (found || !node.isTextblock) return !found;
        // A picture or the end of a line counts as one, as in the document.
        const text = node.textBetween(0, node.content.size, undefined, ' ');
        const place = findWord(text, words);
        if (place) found = { from: pos + 1 + place.from, to: pos + 1 + place.to };
        return false;
      });
      if (!found) return false;
      editor.chain().setTextSelection(found).scrollIntoView().run();
      goThere();
      return true;
    },
    focusEnd: () => {
      if (source) plain.current?.focusEnd();
      else {
        editor.commands.setTextSelection(editor.state.doc.content.size);
        goThere();
      }
    },
    focused: () => (source ? (plain.current?.focused() ?? false) : editor.isFocused),
  }));

  const chooser = useFileChooser((files) => insertFiles(editor, files));
  const showTools = !brief || used;
  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      <span
        id={id}
        className={brief ? 'sr-only' : 'w-fit text-body-sm-strong text-text-subtle'}
        onClick={() => editor.commands.focus()}
      >
        {label}
      </span>
      <div
        ref={box}
        onFocus={() => setUsed(true)}
        onBlur={(event) => {
          const to = event.relatedTarget;
          // Its own buttons and menus are part of it.
          if (box.current?.contains(to) || to?.closest('[data-editor-part], [role="menu"]')) return;
          onBlur?.();
        }}
        className={clsx(
          'flex w-full min-w-0 flex-col rounded-6 border bg-bg-surface focus-within:border-brand-600 focus-within:shadow-[inset_0_0_0_1px_var(--color-brand-600)]',
          error
            ? 'border-red-600 shadow-[inset_0_0_0_1px_var(--color-red-600)]'
            : 'border-line-strong',
        )}
      >
        {showTools && (
          <Toolbar
            label={label}
            editor={editor}
            source={source}
            onLink={() => setLinking(true)}
            onFiles={upload ? chooser.choose : null}
          >
            <ToolbarButton
              type="button"
              aria-pressed={source}
              disabled={!safe}
              title={source ? 'Back to the editor' : 'Edit the Markdown itself'}
              onClick={() => setWantsSource(!wantsSource)}
              className={clsx(
                toolLook,
                'ml-auto px-2 text-body-sm-strong',
                source && 'bg-brand-100 text-brand-700!',
              )}
            >
              Markdown
            </ToolbarButton>
          </Toolbar>
        )}
        {chooser.element}
        <div className={clsx('min-h-0 overflow-y-auto', tall ? 'max-h-[60vh]' : 'max-h-80')}>
          <div hidden={source}>
            <EditorContent editor={editor} />
          </div>
          {source && (
            <PlainField
              {...props}
              bare
              autoFocus={wantsSource}
              onBlur={() => undefined}
              handle={plain}
              onChange={onChange}
            />
          )}
        </div>
      </div>
      {!safe && (
        <p className="text-body-sm text-text-subtle">
          This text has Markdown that the editor can’t show, so you see the Markdown itself.
        </p>
      )}
      {note && (
        <p id={`${id}-note`} role="alert" className="text-body-sm-strong text-red-600">
          {note}
        </p>
      )}
      {linking && <LinkBox editor={editor} onClose={() => setLinking(false)} />}
    </div>
  );
}
