const getKey = (uid: string) => `runway.hideOnOpen.${uid}`;

/** Whether this device masks the amounts each time Runway opens. Off unless chosen. */
export const readHidesOnOpen = (uid: string) => {
  try {
    return localStorage.getItem(getKey(uid)) === 'on';
  } catch {
    return false;
  }
};

export const saveHidesOnOpen = (uid: string, isOn: boolean) => {
  try {
    localStorage.setItem(getKey(uid), isOn ? 'on' : 'off');
  } catch {
    // Storage can be blocked; the switch still holds for this visit.
  }
};
