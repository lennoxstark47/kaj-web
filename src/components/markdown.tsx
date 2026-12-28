import clsx from 'clsx';
import { createContext, useContext, type ReactNode } from 'react';
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Nodes } from 'mdast';
import { fileAddress } from '../api/files';
import { useAddress } from '../api/queries';
import { AttachedImage, fileIn } from './attached-image';

/** An address that could run something has already been emptied. Without one, it is only text. */
function Out({ href, children }: { href: string | undefined; children: ReactNode }) {
  const file = fileIn(href);
  if (file) return <ToFile id={file}>{children}</ToFile>;
  if (!href) return <span>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
    </a>
  );
}

function ToFile({ id, children }: { id: string; children: ReactNode }) {
  const { workspace } = useAddress();
  return (
    <a href={fileAddress(workspace, id, true)} download>
      {children}
    </a>
  );
}

type Check = (place: number, checked: boolean) => void;
const CheckContext = createContext<Check | null>(null);
/** Where the item of a checklist begins in the Markdown. */
const PlaceContext = createContext<number | null>(null);

function Box({ checked }: { checked: boolean }) {
  const onCheck = useContext(CheckContext);
  const place = useContext(PlaceContext);
  const canCheck = onCheck !== null && place !== null;
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={!canCheck}
      aria-label={checked ? 'Done' : 'Not done'}
      onChange={() => canCheck && onCheck(place, !checked)}
    />
  );
}

/** Ticks one item of a checklist, and changes nothing else in the text. */
export const withCheck = (text: string, place: number, checked: boolean) =>
  text.slice(0, place) + text.slice(place).replace(/\[[ xX]\]/, checked ? '[x]' : '[ ]');

// How it looks is in styles.css, because the editor looks the same.
const components: Components = {
  a: ({ href, children }) => <Out href={href}>{children}</Out>,
  // A picture from elsewhere would tell another server who is reading. Show a link instead.
  img: ({ src, alt }) => {
    const file = typeof src === 'string' ? fileIn(src) : null;
    if (file) return <AttachedImage id={file} alt={alt ?? ''} />;
    return <Out href={typeof src === 'string' ? src : undefined}>{alt || 'Picture'}</Out>;
  },
  // Below the page's own headings, so its outline stays in order.
  h1: ({ children }) => <h3 className="h1">{children}</h3>,
  h2: ({ children }) => <h3 className="h2">{children}</h3>,
  h3: ({ children }) => <h4 className="h3">{children}</h4>,
  h4: ({ children }) => <h5 className="h4">{children}</h5>,
  h5: ({ children }) => <h5 className="h4">{children}</h5>,
  h6: ({ children }) => <h5 className="h4">{children}</h5>,
  li: ({ node, className, children }) =>
    className === 'task-list-item' ? (
      <PlaceContext.Provider value={node?.position?.start.offset ?? null}>
        <li data-checked>{children}</li>
      </PlaceContext.Provider>
    ) : (
      <li>{children}</li>
    ),
  input: ({ checked }) => <Box checked={checked ?? false} />,
  pre: ({ children }) => <pre tabIndex={0}>{children}</pre>,
  table: ({ children }) => (
    <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table">
      <table>{children}</table>
    </div>
  ),
};

/** HTML is shown as text, apart from <br>. In a table it is the only way to begin a new line. */
function remarkLineEnds() {
  const visit = (node: Nodes) => {
    if (!('children' in node)) return;
    node.children.forEach((child, index) => {
      if (child.type === 'html' && /^<br\s*\/?>$/i.test(child.value)) {
        node.children[index] = { type: 'break' };
      } else visit(child);
    });
  };
  return visit;
}

const isFile = /^kajfile:[0-9a-f-]{36}$/;

/** Shows what people wrote. HTML in it is shown as text, and links can't run anything. */
export function Prose({
  children,
  className,
  onCheck = null,
}: {
  children: string;
  className?: string;
  /** Makes the checkboxes of checklists work. */
  onCheck?: Check | null;
}) {
  return (
    <div className={clsx('kaj-text min-w-0', className)}>
      <CheckContext.Provider value={onCheck}>
        <Markdown
          remarkPlugins={[remarkGfm, remarkLineEnds]}
          components={components}
          urlTransform={(url) => (isFile.test(url) ? url : defaultUrlTransform(url))}
        >
          {children}
        </Markdown>
      </CheckContext.Provider>
    </div>
  );
}
