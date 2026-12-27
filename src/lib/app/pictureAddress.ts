/** The address of a picture in `public/`, ending in a version of what it shows, so a browser never keeps an old one. The build supplies the versions; the dev server and scripts get the plain address. */
export const pictureAddress = (path: string) => {
  const version = globalThis.__PICTURE_VERSIONS__?.[path];
  const result = version === undefined ? path : `${path}?v=${version}`;
  return result;
};
