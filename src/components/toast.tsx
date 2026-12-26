import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { Toast as Radix } from 'radix-ui';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ClaudeMark } from './identity';

type Message = {
  title: string;
  detail?: string;
  action?: { label: string; run: () => void };
  problem?: boolean;
  /** Something Claude did, shown with its mark. */
  claude?: boolean;
  /** Read at a glance, so it leaves sooner and what is under it can be used again. */
  brief?: boolean;
};
type Shown = Message & { id: number };

const ToastContext = createContext<(message: Message) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown[]>([]);
  const nextId = useRef(0);
  const show = useCallback((message: Message) => {
    const id = nextId.current++;
    setShown((all) => [...all.slice(-2), { ...message, id }]);
  }, []);
  const remove = (id: number) => setShown((all) => all.filter((toast) => toast.id !== id));
  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      <Radix.Provider duration={8000} label="Message">
        {children}
        {shown.map((toast) => {
          const Icon = toast.problem ? CircleAlert : CircleCheck;
          return (
            <Radix.Root
              key={toast.id}
              duration={toast.brief ? 2500 : 8000}
              onOpenChange={(open) => !open && remove(toast.id)}
              className="flex w-90 max-w-full items-start gap-3 rounded-8 bg-bg-raised p-4 shadow-overlay"
            >
              {toast.claude ? (
                <ClaudeMark named={false} />
              ) : (
                <Icon
                  size={16}
                  aria-hidden
                  className={
                    toast.problem
                      ? 'mt-0.5 shrink-0 text-red-600'
                      : 'mt-0.5 shrink-0 text-green-600'
                  }
                />
              )}
              <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <Radix.Title className="text-body-md-strong">{toast.title}</Radix.Title>
                {toast.detail && (
                  <Radix.Description className="text-body-sm text-text-subtle">
                    {toast.detail}
                  </Radix.Description>
                )}
                {toast.action && (
                  <Radix.Action
                    altText={toast.action.label}
                    onClick={toast.action.run}
                    className="rounded-4 text-body-sm-strong text-brand-600 hover:underline"
                  >
                    {toast.action.label}
                  </Radix.Action>
                )}
              </div>
              <Radix.Close
                aria-label="Dismiss"
                className="rounded-4 text-text-subtle hover:bg-bg-neutral"
              >
                <X size={16} aria-hidden />
              </Radix.Close>
            </Radix.Root>
          );
        })}
        <Radix.Viewport className="fixed right-4 bottom-4 z-50 flex max-w-[calc(100vw-32px)] flex-col gap-2" />
      </Radix.Provider>
    </ToastContext.Provider>
  );
}
