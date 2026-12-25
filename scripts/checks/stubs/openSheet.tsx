import type { ReactNode } from 'react';

// A sheet lives in a portal the server renderer never draws, so it is drawn where it stands.
export default function OpenSheet({
  title,
  actions,
  children,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section>
      <h2>{title}</h2>
      {actions}
      {children}
    </section>
  );
}
