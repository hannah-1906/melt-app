import { useContext } from 'react';
import { NostrDataContext } from './NostrDataContext';

export function useNostrData() {
  const context = useContext(NostrDataContext);
  if (context === undefined) {
    throw new Error('useNostrData must be used within a NostrDataProvider');
  }
  return context;
}
