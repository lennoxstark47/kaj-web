import { Download, X } from 'lucide-react';
import { Dialog as Radix } from 'radix-ui';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { fileAddress } from '../api/files';
import { useAddress } from '../api/queries';

type Shown = { id: string; name: string };
const PreviewContext = createContext<(picture: Shown) => void>(() => undefined);
/** Shows a picture as large as the window allows. */
export const usePreview = () => useContext(PreviewContext);

const button = 'rounded-6 p-2 text-text-on-code hover:bg-bg-surface/15';

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const { workspace } = useAddress();
  return (
    <PreviewContext.Provider value={setShown}>
      {children}
      <Radix.Root open={shown !== null} onOpenChange={(open) => !open && setShown(null)}>
        <Radix.Portal>
          <Radix.Overlay className="fixed inset-0 z-50 bg-bg-scrim/90" />
          {shown && (
            <Radix.Content
              aria-describedby={undefined}
              className="fixed inset-0 z-50 flex flex-col focus-visible:shadow-none"
            >
              <div className="flex items-center gap-2 px-6 py-3">
                <Radix.Title className="min-w-0 flex-1 truncate text-body-md-strong text-text-on-code">
                  {shown.name}
                </Radix.Title>
                <a
                  href={fileAddress(workspace, shown.id, true)}
                  download
                  aria-label={`Download ${shown.name}`}
                  title="Download"
                  className={button}
                >
                  <Download size={16} aria-hidden />
                </a>
                <Radix.Close aria-label="Close" className={button}>
                  <X size={16} aria-hidden />
                </Radix.Close>
              </div>
              {/* Beside the picture is outside, as in every other viewer. */}
              <div
                className="flex min-h-0 flex-1 items-center justify-center p-6 pt-0"
                onClick={(event) => event.target === event.currentTarget && setShown(null)}
              >
                <img
                  src={fileAddress(workspace, shown.id)}
                  alt={shown.name}
                  className="max-h-full max-w-full rounded-6 bg-bg-surface object-contain"
                />
              </div>
            </Radix.Content>
          )}
        </Radix.Portal>
      </Radix.Root>
    </PreviewContext.Provider>
  );
}
