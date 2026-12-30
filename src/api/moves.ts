import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError, read } from './client';
import { patiently } from './files';
import { keys, useAddress } from './queries';
import type { paths } from './schema';

/* Moving a project to another workspace: its file goes out in one piece, and comes in in parts. */

const w = '/api/v1/w/{workspace}';
export type ProjectImport =
  paths['/api/v1/w/{workspace}/project-imports/{id}']['get']['responses'][200]['content']['application/json'];
export type ImportPreview = NonNullable<ProjectImport['preview']>;
export type ImportedPerson = ImportPreview['people'][number];

/**
 * Gets the file and saves it. Not with a plain link, because the browser would save an error, such as
 * "too large", as if it were the project.
 */
export function useExportProject() {
  const { workspace, key } = useAddress();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (files: boolean) => {
      const { data, response } = await api.GET(`${w}/projects/{key}/export`, {
        params: { path: { workspace, key }, query: files ? {} : { without: 'files' } },
        parseAs: 'blob',
      });
      const name = /filename="?([^";]+)/.exec(response.headers.get('content-disposition') ?? '');
      const address = URL.createObjectURL(data as unknown as Blob);
      const link = document.createElement('a');
      link.href = address;
      link.download = name?.[1] ?? `kaj-${key.toLowerCase()}.zip`;
      link.click();
      // The browser needs it until it has begun to save.
      setTimeout(() => URL.revokeObjectURL(address), 60_000);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.changes(workspace, key) }),
  });
}

const importKey = (workspace: string, id: string) => ['w', workspace, 'imports', id];

/** Looks again every second while Kaj imports it. */
export function useImport(id: string) {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: importKey(workspace, id),
    queryFn: () =>
      read(api.GET(`${w}/project-imports/{id}`, { params: { path: { workspace, id } } })),
    refetchInterval: ({ state }) => (state.data?.state === 'importing' ? 1000 : false),
  });
}

/** Sends a project file. sent goes from 0 to 1. */
export function useSendProject() {
  const { workspace } = useAddress();
  const client = useQueryClient();
  const [sent, setSent] = useState(0);
  const send = useMutation({
    mutationFn: async (file: File) => {
      setSent(0);
      if (file.size === 0) throw new Error('This file is empty.');
      const { id, parts, partBytes } = await read(
        api.POST(`${w}/project-imports`, {
          params: { path: { workspace } },
          body: { bytes: file.size },
        }),
      );
      for (let part = 1; ; part += 1) {
        const answer = await patiently(() =>
          read(
            api.PUT(`${w}/project-imports/{id}/parts/{part}`, {
              params: { path: { workspace, id, part: String(part) } },
              headers: { 'content-type': 'application/octet-stream' },
              body: file.slice((part - 1) * partBytes, part * partBytes) as unknown as string,
              bodySerializer: (body) => body,
            }),
          ),
        );
        setSent(part / parts);
        if (part < parts) continue;
        if (answer.state === 'failed') {
          throw new ApiError(400, 'damaged', answer.problem ?? 'This file can’t be imported.');
        }
        client.setQueryData(importKey(workspace, id), answer);
        return answer;
      }
    },
  });
  return { ...send, sent };
}

export function useStartImport(id: string) {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; key: string; people: Record<string, string> }) =>
      read(
        api.POST(`${w}/project-imports/{id}/import`, {
          params: { path: { workspace, id } },
          body,
        }),
      ),
    onSuccess: (now) => client.setQueryData(importKey(workspace, id), now),
  });
}

export function useDiscardImport() {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      read(api.DELETE(`${w}/project-imports/{id}`, { params: { path: { workspace, id } } })),
    onSuccess: (_nothing, id) => client.removeQueries({ queryKey: importKey(workspace, id) }),
  });
}

/** Everything of a placeholder becomes this person's, so every list may have changed. */
export function useMatchPlaceholder() {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, person }: { id: string; person: string }) =>
      read(
        api.POST(`${w}/members/{id}/match`, {
          params: { path: { workspace, id } },
          body: { person },
        }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['w', workspace] }),
  });
}
