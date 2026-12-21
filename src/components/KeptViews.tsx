import { Activity, type ReactNode } from 'react';
import { useIsViewShown, ViewShownContext } from '@/hooks/useIsViewShown';

interface KeptViewProps {
  isShown: boolean;
  children: ReactNode;
}

/** One view kept built while hidden: its effects and store subscriptions pause, and the overlays it opened draw closed until it shows again (`useIsViewShown`). */
export function KeptView({ isShown, children }: KeptViewProps) {
  const isParentShown = useIsViewShown();
  return (
    <Activity mode={isShown ? 'visible' : 'hidden'}>
      <ViewShownContext.Provider value={isShown && isParentShown}>
        {children}
      </ViewShownContext.Provider>
    </Activity>
  );
}

interface KeptViewsProps<K extends string> {
  views: readonly K[];
  /** The view on screen; null hides them all (a page-sized screen sits over them). */
  activeView: K | null;
  render: (view: K) => ReactNode;
}

/** Sibling views (an app's tabs) kept built while hidden, so coming back to one shows it at once instead of rebuilding it. Hidden views are built at idle priority. */
function KeptViews<K extends string>({
  views,
  activeView,
  render,
}: KeptViewsProps<K>) {
  return views.map((view) => (
    <KeptView key={view} isShown={view === activeView}>
      {render(view)}
    </KeptView>
  ));
}

export default KeptViews;
