import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, read } from './client';
import { keys, useAddress, useWorkspace, type Attachment } from './queries';

/* Files on issues. Each is sent in parts, because servers on the way refuse large requests. */

const w = '/api/v1/w/{workspace}';

/** Where the browser finds a file. It asks each time whether this person may still see it. */
export const fileAddress = (workspace: string, id: string, download = false) =>
  `/api/v1/w/${workspace}/attachments/${id}/file${download ? '?download=1' : ''}`;

export type Upload = {
  /** Made here, because the server's own id comes later. */
  local: number;
  name: string;
  bytes: number;
  /** From 0 to 1. */
  sent: number;
  problem?: string;
};

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** A connection that drops for a moment shouldn't lose a large file. Sending a part twice does no harm. */
export async function patiently<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      const passing = error instanceof ApiError && (error.status === 0 || error.status >= 500);
      if (!passing || attempt === 4) throw error;
      await wait(1000 * attempt);
    }
  }
}

/** "image.png" is what every browser calls a screenshot, and a list of those says nothing. */
export function nameOf(file: File, now = new Date()) {
  const ending = /^image\.(png|jpe?g|gif|webp)$/i.exec(file.name)?.[1];
  if (!ending) return file.name;
  const two = (n: number) => String(n).padStart(2, '0');
  const day = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-');
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('.');
  return `Screenshot ${day} ${time}.${ending}`;
}

export const sayBytes = (bytes: number) => {
  if (bytes < 1000) return `${bytes} bytes`;
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
};

/**
 * The files that are being added to an issue, or to one that is still being written (issue is null).
 * Off when Kaj has nowhere to keep files.
 */
export function useUploads(project: string, issue: string | null) {
  const { workspace } = useAddress();
  const { data } = useWorkspace();
  const client = useQueryClient();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const next = useRef(0);
  const most = data?.mostFileBytes ?? null;

  const underway = uploads.some(({ problem }) => problem === undefined);
  useEffect(() => {
    if (!underway) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [underway]);

  async function send(file: File, name: string, onSent: (sent: number) => void) {
    if (most !== null && file.size > most) {
      throw new Error(`A file can have ${most / 1_000_000} MB at most.`);
    }
    if (file.size === 0) throw new Error('This file is empty.');
    const { id, parts, partBytes } = await read(
      api.POST(`${w}/projects/{key}/attachments`, {
        params: { path: { workspace, key: project } },
        body: { name, bytes: file.size, issue },
      }),
    );
    for (let part = 1; ; part += 1) {
      const { attachment } = await patiently(() =>
        read(
          api.PUT(`${w}/attachments/{id}/parts/{part}`, {
            params: { path: { workspace, id, part: String(part) } },
            headers: { 'content-type': 'application/octet-stream' },
            body: file.slice((part - 1) * partBytes, part * partBytes) as unknown as string,
            bodySerializer: (body) => body,
          }),
        ),
      );
      onSent(part / parts);
      if (attachment) return attachment;
      if (part >= parts) throw new Error('The file didn’t arrive. Add it again.');
    }
  }

  const add = async (file: File): Promise<Attachment> => {
    const local = next.current++;
    const name = nameOf(file);
    const change = (values: Partial<Upload>) =>
      setUploads((all) => all.map((one) => (one.local === local ? { ...one, ...values } : one)));
    setUploads((all) => [...all, { local, name, bytes: file.size, sent: 0 }]);
    try {
      const added = await send(file, name, (sent) => change({ sent }));
      if (issue) await client.invalidateQueries({ queryKey: keys.issue(workspace, issue) });
      setUploads((all) => all.filter((one) => one.local !== local));
      return added;
    } catch (error) {
      change({ problem: error instanceof Error ? error.message : 'It can’t be added.' });
      throw error;
    }
  };
  return {
    uploads,
    underway,
    add: most === null ? null : add,
    dismiss: (local: number) => setUploads((all) => all.filter((one) => one.local !== local)),
  };
}
export type Uploads = ReturnType<typeof useUploads>;

/** Takes a file away for everyone. */
export function useDeleteAttachment(issue: string | null) {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return async (id: string) => {
    await read(api.DELETE(`${w}/attachments/{id}`, { params: { path: { workspace, id } } }));
    if (issue) await client.invalidateQueries({ queryKey: keys.issue(workspace, issue) });
  };
}
