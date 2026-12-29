import { Lightbulb } from 'lucide-react';
import { useId, useState } from 'react';
import type { DraftedProject } from '../../api/queries';
import { Checkbox } from '../../components/field';
import { Count, EpicLabel, TypeIcon } from '../../components/issue';
import { inOneLine, whereFrom, type Source, type Ticket } from './words';

/** The sentences that something comes from, so that everybody can check it. */
export function Sources({
  sources,
  documents,
}: {
  sources: Source[];
  documents: DraftedProject['documents'];
}) {
  return (
    <ul aria-label="Where it comes from" className="flex flex-col gap-1.5">
      {sources.map((source) => (
        <li key={`${source.document} ${source.text}`} className="wrap-anywhere">
          “{source.text}”
          <span className="block text-body-sm text-text-subtle">
            {inOneLine(whereFrom(source, documents))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** An issue that doesn't exist yet. Its title opens what is known about it. */
export function TicketRow({
  ticket,
  ticked,
  epic,
  documents,
  onTick,
}: {
  ticket: Ticket;
  ticked: boolean;
  epic: string | null;
  documents: DraftedProject['documents'];
  onTick: () => void;
}) {
  const [open, setOpen] = useState(false);
  const details = useId();
  const { type, title, points, sources, doneWhen, notes, findings } = ticket;
  const from = whereFrom(sources[0]!, documents);
  return (
    <li className="border-b border-line first:rounded-t-6 last:rounded-b-6 last:border-b-0">
      <div className="flex min-h-10 items-center gap-3 px-3 hover:bg-brand-50">
        <Checkbox checked={ticked} onChange={onTick} label={title} />
        <TypeIcon type={type} named />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? details : undefined}
          onClick={() => setOpen(!open)}
          title={title}
          className="min-w-0 flex-1 truncate rounded-4 text-left hover:underline"
        >
          {title}
        </button>
        {findings.length > 0 && (
          <span title={findings.join('\n')} className="flex shrink-0">
            <Lightbulb size={16} aria-hidden className="text-text-subtle" />
            <span className="sr-only">Could be clearer: {findings.join('. ')}</span>
          </span>
        )}
        <span className="hidden w-23 shrink-0 lg:flex">
          {epic && <EpicLabel>{epic}</EpicLabel>}
        </span>
        <span
          title={inOneLine(from)}
          className="hidden w-40 shrink-0 text-body-sm text-text-subtle md:flex"
        >
          <span className="truncate">{from.name}</span>
          {from.place !== '' && (
            <span className={sources[0]!.page === null ? 'truncate' : 'shrink-0'}>
              ,&nbsp;{from.place}
            </span>
          )}
        </span>
        <span className="flex w-7 shrink-0 justify-end">
          {points !== null && <Count label={points === 1 ? 'point' : 'points'}>{points}</Count>}
        </span>
      </div>
      {open && (
        <div id={details} className="flex flex-col gap-3 border-t border-line py-3 pr-4 pl-10">
          {notes !== '' && <p className="wrap-anywhere whitespace-pre-line">{notes}</p>}
          {doneWhen && (
            <p className="wrap-anywhere">
              <span className="text-body-md-strong">Done when:</span> {doneWhen}
            </p>
          )}
          <Sources sources={sources} documents={documents} />
          {findings.length > 0 && (
            <div className="flex gap-2 text-text-subtle">
              <Lightbulb size={16} aria-hidden className="mt-0.5 shrink-0" />
              <ul aria-label="Could be clearer">
                {findings.map((finding) => (
                  <li key={finding}>{finding}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
