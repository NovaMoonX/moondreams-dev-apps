import type { ReactNode } from 'react';

// Nothing scrolls into view in a check, so everything is mounted.
export default function LazyMount({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}
