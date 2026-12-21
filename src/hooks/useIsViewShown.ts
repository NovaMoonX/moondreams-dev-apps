import { createContext, useContext } from 'react';

export const ViewShownContext = createContext(true);

/** False inside a view kept built while hidden (`KeptViews`): an overlay it opened draws closed, since a portal is not hidden with its view. */
export function useIsViewShown() {
  return useContext(ViewShownContext);
}
