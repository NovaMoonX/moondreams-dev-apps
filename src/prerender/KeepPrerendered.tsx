import Loading from '@ui/Loading';

// A prerendered page (src/prerender/pages.ts) arrives with its HTML already inside #root. React clears #root on its
// first render, so while the page's own code still loads, this shows that same HTML instead of the loading screen:
// the page stays on screen until the app draws it again. Read before React renders; empty on every other page.
const prerendered =
  typeof document === 'undefined'
    ? ''
    : (document.getElementById('root')?.innerHTML ?? '');

export default function KeepPrerendered() {
  if (prerendered === '') return <Loading />;
  return (
    <div
      style={{ display: 'contents' }}
      dangerouslySetInnerHTML={{ __html: prerendered }}
    />
  );
}
