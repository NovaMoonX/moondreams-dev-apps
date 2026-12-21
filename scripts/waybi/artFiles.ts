import {
  artToSvg,
  PIP,
  PIP_ART,
} from '../../packages/shared/src/waybi/art/index.ts';

// The image files drawn from Waybi's shared art (packages/shared/src/waybi/art): `npm run make:waybi-art` writes
// them and `npm run check:waybi-art` fails when one has drifted from the drawings.
export const WAYBI_ART_FILES: { path: string; svg: string }[] = [
  // The site's logo for Waybi (Home's From the app stores row, the admin dashboard): Pip at about 62% on the dusk
  // purple, square, as every app's logo is (docs/conventions/brand.md).
  {
    path: 'public/logos/by-app/logo-waybi.svg',
    svg: artToSvg(PIP_ART, {
      size: 1024,
      background: PIP.backdrop,
      inset: 0.62,
    }),
  },
  // Pip as vector art in the app's folder, for anything outside the app that needs the owl.
  {
    path: 'native/waybi/assets/pip.svg',
    svg: artToSvg(PIP_ART, { size: 200 }),
  },
];
