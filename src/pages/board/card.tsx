import { useDraggable } from '@dnd-kit/core';
import clsx from 'clsx';
import { Calendar, Copy, Ellipsis, GitPullRequest, MessageSquare, Workflow } from 'lucide-react';
import { memo, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Card as CardData, Project, Status } from '../../api/queries';
import { useAddress } from '../../api/queries';
import { ClaudeNoteText } from '../../components/claude-note';
import { issuePath, useCopyLink } from '../../components/copy';
import { Avatar, ClaudeMark, Unassigned } from '../../components/identity';
import { Count, EpicLabel, PriorityIcon, StatusLabel, TypeIcon } from '../../components/issue';
import { IssueMenuItems } from '../../components/issue-menu';
import { Menu } from '../../components/menu';
import { describeMark } from '../../components/pull-request';
import { calendarDate } from '../../time';

const chip = 'flex items-center gap-1 text-body-sm text-text-subtle tabular-nums';

/** What is written on a card. The card being dragged shows the same. */
export const CardFace = memo(function CardFace({
  card,
  title,
  status,
}: {
  card: CardData;
  title?: ReactNode;
  /** Given only where the column holds several statuses, so the card says which one it is in. */
  status?: Status | undefined;
}) {
  const { assignee, comments, dueOn, parent, points, pullRequests, subtasks } = card;
  return (
    <>
      <div className="flex flex-col items-start gap-2 p-3">
        <div className="w-full wrap-anywhere">{title ?? card.title}</div>
        {(parent || status) && (
          <div className="flex max-w-full flex-wrap items-center gap-1.5">
            {parent && <EpicLabel>{card.type === 'subtask' ? parent.key : parent.title}</EpicLabel>}
            {status && <StatusLabel status={status} />}
          </div>
        )}
        {dueOn || subtasks.total > 0 || comments > 0 || pullRequests ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {dueOn && (
              <span className={chip}>
                <Calendar size={14} role="img" aria-label="Due" />
                {calendarDate(dueOn)}
              </span>
            )}
            {subtasks.total > 0 && (
              <span className={chip}>
                <Workflow size={14} role="img" aria-label="Subtasks done" />
                {subtasks.done}/{subtasks.total}
              </span>
            )}
            {comments > 0 && (
              <span className={chip}>
                <MessageSquare size={14} role="img" aria-label="Comments" />
                {comments}
              </span>
            )}
            {pullRequests && (
              <span className={chip}>
                <GitPullRequest size={14} role="img" aria-label="Pull requests" />
                {describeMark(pullRequests)}
              </span>
            )}
          </div>
        ) : null}
        <div className="flex w-full items-center gap-1.5">
          <TypeIcon type={card.type} named />
          <span className="flex-1 text-body-sm-strong text-text-subtlest">{card.key}</span>
          {points !== null && <Count label={points === 1 ? 'point' : 'points'}>{points}</Count>}
          <PriorityIcon priority={card.priority} named />
          <span title={assignee?.name ?? 'Unassigned'} className="flex">
            {assignee ? <Avatar id={assignee.id} name={assignee.name} /> : <Unassigned />}
            <span className="sr-only">{assignee?.name ?? 'Unassigned'}</span>
          </span>
        </div>
      </div>
      {card.claude && (
        <div className="flex items-center gap-1.5 rounded-b-6 border-t border-claude-100 bg-claude-50 px-3 py-1.5 text-body-sm-strong text-claude-800">
          <ClaudeMark size={16} named={false} />
          <ClaudeNoteText note={card.claude} />
        </div>
      )}
    </>
  );
});

type Props = {
  card: CardData;
  project: Project;
  canMove: boolean;
  /** "lifted" while its place is being chosen from the keyboard. */
  state: 'resting' | 'dragged' | 'lifted';
  /** The card's status, where its column shows several and the header can't say which. */
  status?: Status | undefined;
  onKeyDown: (event: KeyboardEvent, card: CardData) => void;
  onBlur: () => void;
};

export const BoardCard = memo(function BoardCard({
  card,
  project,
  canMove,
  state,
  status,
  onKeyDown,
  onBlur,
}: Props) {
  const { workspace } = useAddress();
  const { setNodeRef, listeners } = useDraggable({ id: card.key, disabled: !canMove });
  // Hundreds of closed menus would slow the board, so a card has its buttons only when they can show.
  const [near, setNear] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const left = (event: FocusEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setNear(false);
  };
  if (state === 'dragged') {
    return (
      <li data-dragged className="rounded-6 border border-dashed border-line-strong bg-bg-neutral">
        <div className="invisible">
          <CardFace card={card} status={status} />
        </div>
      </li>
    );
  }
  return (
    <li
      ref={setNodeRef}
      data-card={card.key}
      {...listeners}
      onMouseEnter={() => setNear(true)}
      onMouseLeave={() => setNear(false)}
      onFocus={() => setNear(true)}
      onBlur={left}
      className={clsx(
        'relative rounded-6 text-left has-[a:focus-visible]:shadow-focus',
        state === 'lifted'
          ? 'z-10 rotate-2 bg-bg-raised shadow-overlay'
          : 'bg-bg-raised shadow-raised hover:bg-brand-50',
        menuOpen && 'bg-brand-50',
      )}
    >
      <CardFace
        card={card}
        status={status}
        title={
          <Link
            to={issuePath(workspace, card.key)}
            draggable={false}
            data-issue={card.key}
            onKeyDown={(event) => onKeyDown(event, card)}
            onBlur={onBlur}
            {...(canMove ? { 'aria-describedby': 'board-keys' } : {})}
            className="after:absolute after:inset-0 after:rounded-6 focus-visible:shadow-none"
          >
            {card.title}
          </Link>
        }
      />
      {state === 'resting' && (
        <QuickActions card={card} project={project} shown={near || menuOpen} onMenu={setMenuOpen} />
      )}
    </li>
  );
});

const touch = window.matchMedia?.('(hover: none)').matches ?? false;

function QuickActions({
  card,
  project,
  shown,
  onMenu,
}: {
  card: CardData;
  project: Project;
  shown: boolean;
  onMenu: (open: boolean) => void;
}) {
  const { workspace } = useAddress();
  const copyLink = useCopyLink();
  if (!shown && !touch) return null;
  const button =
    'flex size-7 items-center justify-center rounded-6 text-text-subtle hover:bg-bg-hover data-[state=open]:bg-brand-100';
  // A press here must not start dragging the card.
  const still = {
    onMouseDown: (event: { stopPropagation: () => void }) => event.stopPropagation(),
    onTouchStart: (event: { stopPropagation: () => void }) => event.stopPropagation(),
  };
  return (
    <div
      {...still}
      className="absolute top-2 right-2 z-10 flex rounded-6 bg-bg-raised shadow-overlay"
    >
      <button
        type="button"
        aria-label={`Copy link to ${card.key}`}
        title="Copy link"
        onClick={() => void copyLink(issuePath(workspace, card.key))}
        className={button}
      >
        <Copy size={16} aria-hidden />
      </button>
      <Menu
        className="w-62"
        label={`Actions for ${card.key}`}
        onOpenChange={onMenu}
        trigger={
          <button
            type="button"
            aria-label={`Actions for ${card.key}`}
            title="More"
            className={button}
          >
            <Ellipsis size={16} aria-hidden />
          </button>
        }
      >
        <IssueMenuItems
          issue={card}
          sprintId={card.sprintId}
          project={project}
          inBoard={{ statusId: card.statusId }}
        />
      </Menu>
    </div>
  );
}
