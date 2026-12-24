import { useToast } from './toast';

export const issuePath = (workspace: string, key: string) =>
  `/w/${workspace}/${key.split('-')[0]}/issues/${key}`;

/** Copies text and says so. "what" starts the message, such as "Prompt". */
export function useCopy() {
  const toast = useToast();
  return async (text: string, what: string, otherwise = 'Select the text and copy it instead.') => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copied` });
    } catch {
      toast({
        problem: true,
        title: `${what} not copied`,
        detail: `Your browser refused. ${otherwise}`,
      });
    }
  };
}

/** Copies the full address of a page inside Kaj. */
export function useCopyLink() {
  const copy = useCopy();
  return (path: string) =>
    copy(window.location.origin + path, 'Link', 'Copy it from the address bar instead.');
}
