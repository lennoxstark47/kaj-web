import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useAddress, type Board, type ClaudeNote, type Entry } from '../api/queries';
import { agoInText } from './claude-note';
import { issuePath } from './copy';
import { useToast } from './toast';

export type News = ClaudeNote & { key: string; status: string };

const verbs = { created: 'created', moved: 'moved', updated: 'updated', restored: 'restored' };

/** One message for everything that arrived together. */
export function describeNews(news: News[]) {
  const [first] = news;
  if (!first) return null;
  const people = [...new Set(news.map((item) => item.by))].join(' and ');
  if (news.length === 1) {
    const to = first.action === 'moved' ? ` to ${first.status}` : '';
    const ago = agoInText(first.at);
    return {
      title: `Claude ${verbs[first.action]} ${first.key}${to}`,
      detail: `${ago[0]!.toUpperCase()}${ago.slice(1)}, for ${people}`,
    };
  }
  const named = news.slice(0, 3).map((item) => item.key);
  const more = news.length > 3 ? ` and ${news.length - 3} more` : '';
  return {
    title: `Claude changed ${news.length} issues`,
    detail: `${named.join(', ')}${more}, for ${people}`,
  };
}

/** What Claude changed after the newest change already on screen. */
export function newsIn(board: Board, since: string): News[] {
  return board.columns
    .flatMap(({ name, issues }) =>
      issues.flatMap(({ key, claude }) =>
        claude && claude.at > since ? [{ ...claude, key, status: name }] : [],
      ),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Says what Claude changed on the open board. What was there when it opened is not news. */
export function useClaudeOnBoard(view: string, board: Board | undefined) {
  const { workspace, key: project } = useAddress();
  const navigate = useNavigate();
  const toast = useToast();
  const seen = useRef<{ view: string; at: string } | null>(null);
  useEffect(() => {
    if (!board) return;
    const shown = `${workspace} ${project} ${view}`;
    const before = seen.current?.view === shown ? seen.current.at : null;
    const news = newsIn(board, before ?? '');
    seen.current = { view: shown, at: news[0]?.at ?? before ?? '' };
    const message = before === null ? null : describeNews(news);
    if (!message) return;
    toast({
      ...message,
      claude: true,
      action:
        news.length === 1
          ? {
              label: 'View issue',
              run: () => void navigate(issuePath(workspace, news[0]!.key)),
            }
          : {
              label: 'View activity',
              run: () => void navigate(`/w/${workspace}/${project}/activity`),
            },
    });
  }, [board, view, workspace, project, navigate, toast]);
}

/** Says when Claude changed or commented on the open issue. */
export function useClaudeOnIssue(key: string, entries: Entry[] | undefined) {
  const toast = useToast();
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (!entries) return;
    const before = seen.current;
    const newest = entries.reduce((latest, { at }) => (at > latest ? at : latest), before ?? '');
    seen.current = newest;
    if (before === null) return;
    const news = entries.filter((entry) => entry.throughClaude && entry.at > before);
    if (news.length === 0) return;
    const comments = news.every((entry) => entry.kind === 'comment');
    toast({
      claude: true,
      title: `Claude ${comments ? 'commented on' : 'updated'} ${key}`,
      detail: `For ${[...new Set(news.map((entry) => entry.by.name))].join(' and ')}`,
    });
  }, [key, entries, toast]);
}
