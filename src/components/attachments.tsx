import { Download, FileText, Paperclip, Trash2, TriangleAlert, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { fileAddress, sayBytes, useDeleteAttachment, type Uploads } from '../api/files';
import { useAddress, type Attachment } from '../api/queries';
import { timeWithClock } from '../time';
import { Button, IconButton } from './button';
import { FormDialog } from './dialog';
import { usePreview } from './preview';

/** Opens the computer's own window to choose files. */
export function useFileChooser(onFiles: (files: File[]) => void) {
  const input = useRef<HTMLInputElement>(null);
  const element = (
    <input
      ref={input}
      type="file"
      multiple
      tabIndex={-1}
      aria-label="Choose files to attach"
      className="sr-only"
      onChange={(event) => {
        onFiles([...(event.target.files ?? [])]);
        // Or choosing the same file again would change nothing.
        event.target.value = '';
      }}
    />
  );
  return { element, choose: () => input.current?.click() };
}

/** Each says by itself in the list what went wrong with it. */
export const addAll = (add: (file: File) => Promise<Attachment>, files: File[]) =>
  Promise.all(files.map((file) => add(file).catch(() => null))).then((all) =>
    all.filter((one) => one !== null),
  );

/** The files of an issue, and those on their way. */
export function AttachmentList({
  files,
  uploads: { uploads, dismiss },
  issue,
  onDeleted,
}: {
  files: Attachment[];
  uploads: Uploads;
  /** Empty while it is being written. A file can then be taken away without a question. */
  issue: string | null;
  onDeleted?: (file: Attachment) => void;
}) {
  const { workspace } = useAddress();
  const preview = usePreview();
  const remove = useDeleteAttachment(issue);
  const list = useRef<HTMLUListElement>(null);
  const [deleting, setDeleting] = useState<Attachment | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const confirm = async (file: Attachment) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await remove(file.id);
      setDeleting(null);
      onDeleted?.(file);
      list.current?.focus();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const row = 'flex min-h-11 items-center gap-3 border-b border-line px-3 py-1.5 last:border-b-0';
  return (
    <>
      <ul
        ref={list}
        tabIndex={-1}
        aria-label="Attached files"
        className="shrink-0 overflow-hidden rounded-8 border border-line"
      >
        {files.map((file) => (
          <li key={file.id} className={row}>
            <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-4 bg-bg-sunken text-text-subtle">
              {file.image ? (
                <img
                  src={fileAddress(workspace, file.id)}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover"
                />
              ) : (
                <FileText size={16} aria-hidden />
              )}
            </span>
            <div className="flex min-w-0 flex-1 flex-col items-start">
              {file.image ? (
                <button
                  type="button"
                  title={file.name}
                  onClick={() => preview(file)}
                  className="max-w-full truncate rounded-4 text-left hover:underline"
                >
                  {file.name}
                </button>
              ) : (
                <a
                  href={fileAddress(workspace, file.id, true)}
                  download
                  title={file.name}
                  className="max-w-full truncate rounded-4 hover:underline"
                >
                  {file.name}
                </a>
              )}
              <span className="max-w-full truncate text-body-sm text-text-subtle">
                {sayBytes(file.bytes)}, {file.by.name},{' '}
                <time dateTime={file.at}>{timeWithClock(file.at)}</time>
              </span>
            </div>
            <a
              href={fileAddress(workspace, file.id, true)}
              download
              aria-label={`Download ${file.name}`}
              title="Download"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-6 text-text-subtle hover:bg-bg-neutral"
            >
              <Download size={16} aria-hidden />
            </a>
            {file.canDelete && (
              <IconButton
                icon={Trash2}
                label={`Delete ${file.name}`}
                onClick={() => {
                  setProblem(undefined);
                  setDeleting(file);
                  if (!issue) void confirm(file);
                }}
              />
            )}
          </li>
        ))}
        {uploads.map((upload) => (
          <li key={`upload-${upload.local}`} className={row}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-4 bg-bg-sunken text-text-subtle">
              {upload.problem ? (
                <TriangleAlert size={16} aria-hidden />
              ) : (
                <Paperclip size={16} aria-hidden />
              )}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate" title={upload.name}>
                {upload.name}
              </span>
              {upload.problem ? (
                <span role="alert" className="text-body-sm-strong text-red-600">
                  {upload.problem}
                </span>
              ) : (
                <progress
                  value={upload.sent}
                  aria-label={`Adding ${upload.name}`}
                  className="h-1 w-full max-w-60 appearance-none overflow-hidden rounded-full bg-bg-neutral [&::-moz-progress-bar]:bg-brand-600 [&::-webkit-progress-bar]:bg-bg-neutral [&::-webkit-progress-value]:bg-brand-600"
                />
              )}
            </div>
            {upload.problem && (
              <IconButton
                icon={X}
                label={`Dismiss ${upload.name}`}
                onClick={() => {
                  dismiss(upload.local);
                  list.current?.focus();
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {deleting && issue && (
        <FormDialog
          open
          title="Delete file"
          description={
            <>
              <span className="wrap-anywhere">{deleting.name}</span> will be gone for everyone, also
              where a text shows it.
            </>
          }
          submitLabel="Delete file"
          onClose={() => setDeleting(null)}
          onSubmit={() => void confirm(deleting)}
          busy={busy}
          error={problem}
        />
      )}
      {!issue && problem && (
        <p role="alert" className="text-body-sm-strong text-red-600">
          {problem}
        </p>
      )}
    </>
  );
}

/** The part of an issue with its files. Nothing shows while there are none. */
export function Attachments({
  files,
  uploads,
  issue,
}: {
  files: Attachment[];
  uploads: Uploads;
  issue: string;
}) {
  const add = uploads.add;
  const chooser = useFileChooser((chosen) => add && void addAll(add, chosen));
  if (files.length === 0 && uploads.uploads.length === 0) return null;
  return (
    <section aria-label="Attachments" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="text-title-sm">Attachments</h2>
        <span className="flex-1 text-body-sm text-text-subtle tabular-nums">{files.length}</span>
        {add && (
          <Button kind="subtle" onClick={chooser.choose}>
            Add files
          </Button>
        )}
        {chooser.element}
      </div>
      <AttachmentList files={files} uploads={uploads} issue={issue} />
    </section>
  );
}
