import { isRunningInEmulator } from '../emulator.js';

/** Where one of the project's HTTP functions is served: its production address, or the emulator's when running there. */
export const getFunctionUrl = (name: string, emulatorHost: string | null) => {
  const project = process.env.GCLOUD_PROJECT ?? 'moondreams-dev-apps';
  return isRunningInEmulator()
    ? `http://${emulatorHost && /^[\w.-]+:\d+$/.test(emulatorHost) ? emulatorHost : '127.0.0.1:5001'}/${project}/us-central1/${name}`
    : `https://us-central1-${project}.cloudfunctions.net/${name}`;
};

/** Where a download link is served. */
export const getDownloadUrl = (token: string, emulatorHost: string | null) =>
  `${getFunctionUrl('passDownload', emulatorHost)}?token=${token}`;
