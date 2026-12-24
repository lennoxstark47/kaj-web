import { useToast } from './toast';

export const issuePath = (workspace: string, key: string) =>
  `/w/${workspace}/${key.split('-')[0]}/issues/${key}`;

/** Copies the full address of a page inside Kaj, and says so. */
export function useCopyLink() {
  const toast = useToast();
  return async (path: string) => {
    try {
      await navigator.clipboard.writeText(window.location.origin + path);
      toast({ title: 'Link copied' });
    } catch {
      toast({
        problem: true,
        title: 'Link not copied',
        detail: 'Your browser refused. Copy it from the address bar instead.',
      });
    }
  };
}
