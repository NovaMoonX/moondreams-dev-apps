import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Whether a tab is in front of the person: its tab focused and the app not in the background. */
export function useInFront(): boolean {
  const isFocused = useIsFocused();
  const [isOpen, setIsOpen] = useState(() => AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setIsOpen(state !== 'background'));
    return () => subscription.remove();
  }, []);
  return isFocused && isOpen;
}
