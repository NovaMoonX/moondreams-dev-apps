// Fails when a screen could show debug viewers details that are open on arrival. A screen reaches debug viewers only
// through `DebugBlock` (a closed Details row) or `useShowError` (a toast's Details button), so the debug gate itself,
// `useCanSeeDebugDetails`, may be read only by the files that draw those two, and the shared `Disclosure` they use must
// start closed with no way to open it from outside.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const GATE_READERS = ['src/debug/debugAccess.ts', 'src/debug/DebugBlock.tsx', 'src/debug/DebugDetails.tsx'];
const GATE = /\buseCanSeeDebugDetails\b/;

const listFiles = (dir) =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return listFiles(rel);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [rel] : [];
  });

/** The files, of those given as [path, text], that read the debug gate without being one of the allowed readers. */
const gateOffenders = (files) => files.filter(([file, text]) => GATE.test(text) && !GATE_READERS.includes(file)).map(([file]) => file);

const disclosureProblems = (disclosure, block) =>
  [
    /useState\(false\)/.test(disclosure) ? null : 'Disclosure no longer starts closed (useState(false))',
    /^\s*\w*open\w*\??\s*:/im.test(disclosure.match(/type DisclosureProps = \{([^}]*)\}/)?.[1] ?? 'open:')
      ? 'Disclosure takes a prop that can open it on arrival (or its props type moved)'
      : null,
    /<Disclosure\b/.test(block) ? null : 'DebugBlock no longer draws its rows inside Disclosure',
    /^\s*icon:\s*ReactNode;/m.test(disclosure.match(/type DisclosureProps = \{([^}]*)\}/)?.[1] ?? '')
      ? null
      : 'Disclosure no longer requires an icon before its label (owner: "it should carry an icon as well")',
  ].filter(Boolean);

// The check proves itself first: a screen reading the gate is caught, and DebugBlock reading it is not.
const selfTest = gateOffenders([
  ['src/app/some-screen.tsx', "import { useCanSeeDebugDetails } from '@/debug/debugAccess';"],
  ['src/debug/DebugBlock.tsx', 'useCanSeeDebugDetails()'],
]);
if (selfTest.join() !== 'src/app/some-screen.tsx') {
  console.error(`The debug check no longer catches a screen reading the gate (got: ${selfTest.join(', ') || 'nothing'}).`);
  process.exit(1);
}

const files = listFiles('src').map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')]);
const offenders = gateOffenders(files);
const problems = disclosureProblems(
  fs.readFileSync(path.join(root, '../../packages/native-ui/src/Disclosure.tsx'), 'utf8'),
  fs.readFileSync(path.join(root, 'src/debug/DebugBlock.tsx'), 'utf8'),
);
if (offenders.length > 0 || problems.length > 0) {
  offenders.forEach((file) =>
    console.error(`${file} reads useCanSeeDebugDetails: put its debug rows in <DebugBlock>, which starts closed.`),
  );
  problems.forEach((problem) => console.error(problem));
  process.exit(1);
}
console.log(`Debug details start closed: ${files.length} files checked, the gate read only in ${GATE_READERS.length} places.`);
