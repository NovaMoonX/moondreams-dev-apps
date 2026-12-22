/** Removes what a person left in this browser when they sign out or another person signs in: unfinished-activity state under `<app>:<uid>:<name>-session`, and anything a signed-out visitor kept under `<app>:signed-out-<name>`. */
export const clearViewerSessions = (uid: string) => {
  try {
    Object.keys(window.localStorage)
      .filter(
        (key) =>
          (key.includes(`:${uid}:`) && key.endsWith('-session')) ||
          /^[^:]+:signed-out-[^:]+$/.test(key),
      )
      .forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Browser storage is not available, so nothing was kept.
  }
};
