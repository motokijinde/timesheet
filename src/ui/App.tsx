import { useEffect, useSyncExternalStore } from 'react';
import { store } from '../data/store';
import { LoginScreen } from './LoginScreen';
import { MainScreen } from './MainScreen';

export const useAppState = () => useSyncExternalStore(store.subscribe, store.getState);

export function App() {
  const { session } = useAppState();

  useEffect(() => {
    if (session) void store.refresh();
  }, [session]);

  return session ? <MainScreen /> : <LoginScreen />;
}
