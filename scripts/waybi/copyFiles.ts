import { storeListingMarkdown } from '../../packages/shared/src/waybi/copy/index.ts';

/** The files written from Waybi's shared copy, which `npm run check:waybi-copy` keeps up to date. */
export const WAYBI_COPY_FILES = [{ path: 'docs/waybi/store-listing.md', text: storeListingMarkdown() }];
