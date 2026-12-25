import { lazy, useState } from 'react';
import type { ComponentType } from 'react';

/**
 * A lazily loaded component that can be fetched ahead of its first use; once fetched it renders at once, with no
 * fallback. Put a `Suspense` boundary round it, and let the route's error screen handle a file that won't load.
 */
export function lazyPart<Props extends object>(
  load: () => Promise<{ default: ComponentType<Props> }>,
) {
  let loaded: ComponentType<Props> | null = null;
  const fetchPart = async () => {
    const part = await load();
    loaded = part.default;
    return part;
  };
  const Lazy = lazy(fetchPart);

  function Part(props: Props) {
    // Held for the life of the mount: swapping types midway would remount it and lose what was typed.
    const [Shown] = useState<ComponentType<Props>>(
      () => loaded ?? (Lazy as unknown as ComponentType<Props>),
    );
    return <Shown {...props} />;
  }

  /** Resolves whether the file is here; a failure is left for the first render to report. */
  const preload = () =>
    fetchPart().then(
      () => true,
      () => false,
    );

  return Object.assign(Part, { preload });
}

/** Fetches parts once the page has nothing better to do, and returns the cancel. */
export function preloadWhenIdle(
  parts: readonly { preload: () => Promise<boolean> }[],
) {
  const run = () => parts.forEach((part) => void part.preload());
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 1200);
  return () => window.clearTimeout(id);
}
