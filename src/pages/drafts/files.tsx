import clsx from 'clsx';
import { FileText, X } from 'lucide-react';
import { useId, useRef, useState, type DragEvent } from 'react';
import { useForgetDocument, useReadDocument } from '../../api/queries';
import { Button, IconButton } from '../../components/button';
import { ErrorNote } from '../../components/notes';

/* Choosing documents for a drafted project, on screen 50. Each is read as soon as it is chosen. */

const most = { files: 10, bytes: 10_000_000 };
const accepted = '.pdf,.docx,.md,.markdown,.txt';

export type Chosen = {
  /** Made here, because the server's own comes later. */
  local: number;
  name: string;
  bytes: number;
  state: 'reading' | 'ready' | 'failed';
  id?: string;
  pages?: number;
  withoutText?: number[];
  problem?: string;
};

export const sayPages = (pages: number) => `${pages} ${pages === 1 ? 'page' : 'pages'}`;

/** The files of one dialog. When it closes without a draft, forget() takes them back. */
export function useDocuments() {
  const [files, setFiles] = useState<Chosen[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const next = useRef(0);
  const { mutateAsync: readFile } = useReadDocument();
  const { mutate: forgetFile } = useForgetDocument();

  const change = (local: number, values: Partial<Chosen>) =>
    setFiles((all) => all.map((one) => (one.local === local ? { ...one, ...values } : one)));

  const add = (list: File[]) => {
    const already = files.filter(({ state }) => state !== 'failed');
    const bytes = [...already.map((one) => one.bytes), ...list.map(({ size }) => size)];
    if (already.length + list.length > most.files) {
      return setProblem('Choose 10 files at most.');
    }
    if (bytes.reduce((sum, size) => sum + size, 0) > most.bytes) {
      return setProblem('These files have more than 10 MB in all. Leave some out.');
    }
    setProblem(null);
    const chosen = list.map((file) => ({ file, local: next.current++ }));
    setFiles((all) => [
      ...all,
      ...chosen.map(({ file, local }) => ({
        local,
        name: file.name,
        bytes: file.size,
        state: 'reading' as const,
      })),
    ]);
    for (const { file, local } of chosen) {
      readFile(file).then(
        ({ id, pages, withoutText }) => change(local, { state: 'ready', id, pages, withoutText }),
        (error: Error) => change(local, { state: 'failed', problem: error.message }),
      );
    }
  };
  const remove = ({ local, id }: Chosen) => {
    setFiles((all) => all.filter((one) => one.local !== local));
    setProblem(null);
    if (id) forgetFile(id);
  };
  const forget = () => files.forEach(({ id }) => id && forgetFile(id));
  return { files, problem, add, remove, forget };
}

/** What a screen reader hears while files are read. */
const say = (files: Chosen[]) => {
  const reading = files.filter(({ state }) => state === 'reading').length;
  if (reading > 0) return `Reading ${reading} ${reading === 1 ? 'file' : 'files'}`;
  return files
    .map(({ name, state, pages }) =>
      state === 'ready' ? `${name}, ${sayPages(pages!)}` : `${name} can’t be used`,
    )
    .join('. ');
};

export function DocumentPicker({
  documents: { files, problem, add, remove },
  error,
}: {
  documents: ReturnType<typeof useDocuments>;
  error?: string | undefined;
}) {
  const label = useId();
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [over, setOver] = useState(false);
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    add([...event.dataTransfer.files]);
  };
  return (
    <div role="group" aria-labelledby={label} className="flex flex-col gap-1">
      <span id={label} className="text-body-sm-strong text-text-subtle">
        Documents
      </span>
      <div
        data-drop
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={clsx(
          'flex flex-col items-center gap-2 rounded-8 px-4 py-4',
          over ? 'bg-brand-50 inset-ring-2 inset-ring-brand-600' : 'bg-bg-sunken',
        )}
      >
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span>Drop files here, or</span>
          <Button ref={button} kind="secondary" onClick={() => input.current?.click()}>
            Choose files
          </Button>
        </div>
        <p className="text-body-sm text-text-subtle">
          PDF, Word, Markdown or text. 10 files at most.
        </p>
        <input
          ref={input}
          type="file"
          multiple
          accept={accepted}
          aria-label="Choose documents"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            add([...(event.target.files ?? [])]);
            // Or choosing the same file again would change nothing.
            event.target.value = '';
          }}
        />
      </div>
      <p role="status" className="sr-only">
        {say(files)}
      </p>
      {files.length > 0 && (
        <ul aria-label="Chosen documents" className="flex flex-col">
          {files.map((file) => (
            <li
              key={file.local}
              className="flex min-h-9 items-center gap-2 border-b border-line py-1 pl-3"
            >
              <FileText size={16} aria-hidden className="shrink-0 text-text-subtle" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate" title={file.name}>
                  {file.name}
                </span>
                {file.state === 'failed' && (
                  <span className="text-body-sm-strong text-red-600">{file.problem}</span>
                )}
                {file.withoutText && file.withoutText.length > 0 && (
                  <span className="text-body-sm text-text-subtle">
                    {sayPages(file.withoutText.length)} without text, which Kaj can’t read
                  </span>
                )}
              </div>
              <span className="shrink-0 text-body-sm text-text-subtle tabular-nums">
                {file.state === 'reading'
                  ? 'Reading…'
                  : file.pages === undefined
                    ? ''
                    : sayPages(file.pages)}
              </span>
              <IconButton
                icon={X}
                label={`Remove ${file.name}`}
                className="size-7"
                onClick={() => {
                  remove(file);
                  // The button is gone, so the keyboard goes on from where files are chosen.
                  button.current?.focus();
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {(problem ?? error) && <ErrorNote>{problem ?? error}</ErrorNote>}
    </div>
  );
}
