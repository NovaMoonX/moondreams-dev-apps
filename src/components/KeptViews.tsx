import { Activity, type ReactNode } from 'react';

interface KeptViewsProps<K extends string> {
  views: readonly K[];
  /** The view on screen; null hides them all (a page-sized screen sits over them). */
  activeView: K | null;
  render: (view: K) => ReactNode;
}

/** Sibling views (an app's tabs) kept built while hidden, so coming back to one shows it at once instead of rebuilding it. Hidden views are built at idle priority and pause their effects and store subscriptions until shown. */
function KeptViews<K extends string>({
  views,
  activeView,
  render,
}: KeptViewsProps<K>) {
  return views.map((view) => (
    <Activity key={view} mode={view === activeView ? 'visible' : 'hidden'}>
      {render(view)}
    </Activity>
  ));
}

export default KeptViews;
