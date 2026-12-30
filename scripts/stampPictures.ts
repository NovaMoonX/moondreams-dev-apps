import { stampPictures } from './appWiring/pictureAddress';

// Run after replacing any picture in public/ that another service is given the address of (docs/conventions/brand.md
// "A new picture gets a new address"); `make:banner` runs it by itself, and `check:apps` fails until it has run.
const changed = stampPictures();
console.log(changed.length > 0 ? `New picture addresses in ${changed.join(', ')}.` : 'Every picture address is current.');
