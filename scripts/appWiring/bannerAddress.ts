import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const BANNERS = 'https://moondreams-dev-apps.web.app/banners';

export const SITE_BANNER = 'social-banner.png';
export const appBanner = (id: string) => `by-app/banner-${id}.png`;

export const hashOf = (picture: Uint8Array) => createHash('sha256').update(picture).digest('hex').slice(0, 8);

/** The address a link preview gives for a picture under `public/banners/`. Chat apps keep a picture by its address, so it ends in the picture's own hash: a new picture is a new address. */
export const bannerAddress = (banner: string, picture: Uint8Array = readFileSync(`public/banners/${banner}`)) =>
  `${BANNERS}/${banner}?v=${hashOf(picture)}`;

/** A file's text with every address of one banner, with or without a version, set to the given one. */
export const withBannerAddress = (text: string, banner: string, address: string) =>
  text
    .split(`${BANNERS}/${banner}`)
    .map((part, index) => (index === 0 ? part : part.replace(/^(\?v=\w*)?/, () => address)))
    .join('');
