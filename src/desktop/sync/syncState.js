import { createContext, useContext } from 'react';

export const SyncContext = createContext(null);

export function useDesktopSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('useDesktopSync must be used within SyncProvider');
  }
  return ctx;
}
