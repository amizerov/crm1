'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import ConfirmDialog, { type ConfirmDialogOptions } from './ConfirmDialog';

type RequestConfirmation = (options: ConfirmDialogOptions) => Promise<boolean>;
const ConfirmationContext = createContext<RequestConfirmation | null>(null);

export default function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<ConfirmDialogOptions | null>(null);
  const resolveRequest = useRef<((accepted: boolean) => void) | null>(null);
  const pathname = usePathname();

  const finish = useCallback((accepted: boolean) => {
    const resolve = resolveRequest.current;
    if (!resolve) return;
    resolveRequest.current = null;
    setDialog(null);
    resolve(accepted);
  }, []);

  useEffect(() => () => finish(false), [finish, pathname]);

  const requestConfirmation = useCallback<RequestConfirmation>(options => {
    if (resolveRequest.current) return Promise.resolve(false);
    return new Promise(resolve => {
      resolveRequest.current = resolve;
      setDialog(options);
    });
  }, []);

  return (
    <ConfirmationContext.Provider value={requestConfirmation}>
      {children}
      {dialog && <ConfirmDialog {...dialog} onCancel={() => finish(false)} onConfirm={() => finish(true)} />}
    </ConfirmationContext.Provider>
  );
}

export function useConfirmation() {
  const requestConfirmation = useContext(ConfirmationContext);
  if (!requestConfirmation) throw new Error('ConfirmationProvider is missing');
  return requestConfirmation;
}
