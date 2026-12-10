import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

// An automatic write (an effect, a listener callback, a timer) is a gap when the app stays closed, so
// each one an app's pages and hooks start is declared in that app's deviceWrites.ts with its reason.
const ROOT = 'src/apps';
const SKIPPED_DIRS = new Set(['engine', 'node_modules']);
const EFFECT_HOOKS = new Set(['useEffect', 'useLayoutEffect']);
const LISTENER_CALLS = new Set(['onSnapshot', 'setInterval']);
const FIRESTORE_WRITES = new Set([
  'setDoc',
  'updateDoc',
  'addDoc',
  'deleteDoc',
  'runTransaction',
  'writeBatch',
  'runRecordedTransaction',
]);
const WRITE_VERB =
  /^(set|add|update|delete|remove|create|save|write|mark|apply|link|match|release|rebuild|ensure|record|sync|upsert|clear|archive|dismiss|pay|settle|rework|seed|claim|complete|persist|store|send|merge|reset|restore|assign|end|join|cancel)[A-Z0-9_]/;
const READ_VERB =
  /^(load|get|is|was|can|has|read|ask|to|find|select|fetch|check|build|compute|use|list)([A-Z0-9_]|$)/;
const REASON =
  /^(server twin: \S|known gap: \S|tap: \S|device fact: \S|first open$)/;
const SHARED_DIRS = ['src/lib', 'src/hooks'];

// A known gap is accepted only for what existed when the check began; the count per app may fall, never rise.
const KNOWN_GAP_CAP: Record<string, number> = {
  'a-list': 1,
  'going-once': 2,
  helm: 9,
  pinch: 1,
  runway: 0,
  'worth-the-wait': 1,
};

export type DeviceWrite = {
  file: string;
  hook: string;
  write: string;
  reason: string;
};
type Found = { file: string; hook: string; write: string };

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return SKIPPED_DIRS.has(name) ? [] : listFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\./.test(name)
      ? [path]
      : [];
  });

const calleeName = (call: ts.CallExpression): string | null => {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) {
    const isRefCall =
      callee.name.text === 'current' && ts.isIdentifier(callee.expression);
    return isRefCall ? callee.expression.text : callee.name.text;
  }
  return null;
};

type Imports = {
  actions: Set<string>;
  others: Set<string>;
  original: Map<string, string>;
};

/** Names imported from `store/actions` are writes; names from other non-slice modules are the dispatch rule's candidates; `original` maps each local name to the name it was exported as. */
const readImports = (source: ts.SourceFile): Imports => {
  const entries = source.statements.flatMap((statement) => {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    )
      return [];
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) return [];
    const from = statement.moduleSpecifier.text;
    return bindings.elements.map((e) => ({
      name: e.name.text,
      exported: (e.propertyName ?? e.name).text,
      from,
    }));
  });
  const named = (test: (from: string) => boolean) =>
    new Set(
      entries.filter((entry) => test(entry.from)).map((entry) => entry.name),
    );
  return {
    actions: named((from) => /(^|\/)store\/actions(\/|$)/.test(from)),
    others: named((from) => !/(^|\/)slices?(\/|$)|Slice$|\/store$/.test(from)),
    original: new Map(entries.map((entry) => [entry.name, entry.exported])),
  };
};

type Writers = Set<string>;

/** The write a call starts: a Firestore write, an action from `store/actions`, a dispatched write thunk, a function of this file that reaches one, or an export of another file of the app or of the shared code that does (named by the name it is called by here). */
const writeOf = (
  call: ts.CallExpression,
  imports: Imports,
  writers: Writers,
  external: Writers,
): string | null => {
  const name = calleeName(call);
  if (!name) return null;
  if (writers.has(name)) return name;
  const original = imports.original.get(name);
  if (original !== undefined && FIRESTORE_WRITES.has(original)) return original;
  if (original === undefined && FIRESTORE_WRITES.has(name)) return name;
  if (original !== undefined && external.has(original)) return name;
  if (imports.actions.has(name)) return READ_VERB.test(name) ? null : name;
  if (name !== 'dispatch') return null;
  const arg = call.arguments[0];
  const thunk = arg && ts.isCallExpression(arg) ? calleeName(arg) : null;
  return thunk && imports.others.has(thunk) && WRITE_VERB.test(thunk)
    ? thunk
    : null;
};

const functionBodies = (source: ts.Node): [string, ts.Node][] => {
  const entries: [string, ts.Node][] = [];
  walk(source, (node) => {
    if (ts.isFunctionDeclaration(node) && node.name && node.body)
      entries.push([node.name.text, node.body]);
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    ) {
      const init = node.initializer;
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init))
        entries.push([node.name.text, init.body]);
    }
  });
  return entries;
};

/** `const merge = useMerge(id)` and `const mergeRef = useRef(merge)`: a name that holds what another name returns or holds. */
const readAliases = (source: ts.SourceFile): [string, string][] => {
  const entries: [string, string][] = [];
  walk(source, (node) => {
    if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name)) return;
    const init = node.initializer;
    if (!init || !ts.isCallExpression(init)) return;
    const callee = calleeName(init);
    const arg = init.arguments[0];
    if (callee === 'useRef' && arg && ts.isIdentifier(arg))
      entries.push([node.name.text, arg.text]);
    else if (callee) entries.push([node.name.text, callee]);
  });
  return entries;
};

/** Functions of this file that reach a write, directly or through another of them or a name holding one. */
const findLocalWriters = (
  source: ts.SourceFile,
  imports: Imports,
  external: Writers,
): Writers => {
  const bodies = functionBodies(source);
  const aliases = readAliases(source);
  const grow = (known: Writers): Writers => {
    const reaching = bodies.filter(([, body]) => {
      const hits: string[] = [];
      walk(body, (node) => {
        const hit = ts.isCallExpression(node)
          ? writeOf(node, imports, known, external)
          : null;
        if (hit) hits.push(hit);
      });
      return hits.length > 0;
    });
    const held = aliases.filter(
      ([, target]) =>
        known.has(target) ||
        reaching.some(([n]) => n === target) ||
        external.has(imports.original.get(target) ?? ''),
    );
    const next = new Set([
      ...known,
      ...reaching.map(([n]) => n),
      ...held.map(([n]) => n),
    ]);
    return next.size === known.size ? known : grow(next);
  };
  return grow(new Set());
};

const isAutomaticBody = (node: ts.Node): node is ts.CallExpression => {
  if (!ts.isCallExpression(node)) return false;
  const name = calleeName(node);
  return name !== null && (EFFECT_HOOKS.has(name) || LISTENER_CALLS.has(name));
};

const enclosingName = (node: ts.Node): string => {
  const named = (current: ts.Node | undefined): string | null => {
    if (!current) return null;
    if (ts.isFunctionDeclaration(current) && current.name)
      return current.name.text;
    if (ts.isVariableDeclaration(current) && ts.isIdentifier(current.name)) {
      const init = current.initializer;
      if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)))
        return current.name.text;
    }
    return named(current.parent);
  };
  return named(node.parent) ?? '(module)';
};

const walk = (node: ts.Node, visit: (node: ts.Node) => void): void => {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
};

const parse = (path: string): ts.SourceFile =>
  ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

const isExported = (node: ts.Node): boolean =>
  ts.canHaveModifiers(node) &&
  (ts.getModifiers(node) ?? []).some(
    (m) => m.kind === ts.SyntaxKind.ExportKeyword,
  );

const exportedNames = (source: ts.SourceFile): string[] =>
  source.statements.flatMap((statement) => {
    if (!isExported(statement)) return [];
    if (ts.isFunctionDeclaration(statement) && statement.name)
      return [statement.name.text];
    if (ts.isVariableStatement(statement))
      return statement.declarationList.declarations.flatMap((d) =>
        ts.isIdentifier(d.name) ? [d.name.text] : [],
      );
    return [];
  });

/** Shared code reaches the server through callables too: an export with a write verb whose body calls one counts. */
const callableWriters = (source: ts.SourceFile): Writers => {
  const callables = new Set<string>();
  walk(source, (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isCallExpression(node.initializer) &&
      calleeName(node.initializer) === 'httpsCallable'
    )
      callables.add(node.name.text);
  });
  return new Set(
    functionBodies(source)
      .filter(([name, body]) => {
        if (!WRITE_VERB.test(name)) return false;
        const calls: string[] = [];
        walk(body, (node) => {
          const callee = ts.isCallExpression(node) ? calleeName(node) : null;
          if (callee && callables.has(callee)) calls.push(callee);
        });
        return calls.length > 0;
      })
      .map(([name]) => name),
  );
};

/** The exported names across `sources` that reach a write, grown until a pass adds none, since one file's export can reach another's. */
const findExportedWriters = (
  sources: ts.SourceFile[],
  seed: Writers,
  isShared: boolean,
): Writers => {
  const grow = (known: Writers): Writers => {
    const next = new Set(known);
    sources.forEach((source) => {
      const local = findLocalWriters(source, readImports(source), known);
      const viaCallable = isShared
        ? callableWriters(source)
        : new Set<string>();
      exportedNames(source)
        .filter((name) => local.has(name) || viaCallable.has(name))
        .forEach((name) => next.add(name));
    });
    return next.size === known.size ? known : grow(next);
  };
  return grow(seed);
};

const scanFile = (
  source: ts.SourceFile,
  appDir: string,
  external: Writers,
): Found[] => {
  const imports = readImports(source);
  const file = relative(appDir, source.fileName);
  const local = findLocalWriters(source, imports, external);
  const bodies: ts.CallExpression[] = [];
  walk(source, (node) => {
    if (isAutomaticBody(node)) bodies.push(node);
  });
  const found = bodies.flatMap((body) => {
    const inside = new Set(
      body.arguments.flatMap((arg) =>
        functionBodies(arg).map(([name]) => name),
      ),
    );
    const writes: ts.CallExpression[] = [];
    body.arguments.forEach((arg) =>
      walk(arg, (node) => {
        if (ts.isCallExpression(node)) writes.push(node);
      }),
    );
    return writes.flatMap((call) => {
      const write = writeOf(call, imports, local, external);
      return write && !inside.has(write)
        ? [{ file, hook: enclosingName(body), write }]
        : [];
    });
  });
  return Array.from(
    new Map(
      found.map((entry) => [
        `${entry.file}|${entry.hook}|${entry.write}`,
        entry,
      ]),
    ).values(),
  );
};

const readList = async (appDir: string): Promise<DeviceWrite[]> => {
  const path = join(appDir, 'deviceWrites.ts');
  if (!existsSync(path)) return [];
  const loaded = (await import(join(process.cwd(), path))) as {
    DEVICE_WRITES: DeviceWrite[];
  };
  return loaded.DEVICE_WRITES;
};

const keyOf = (entry: Found) => `${entry.file}|${entry.hook}|${entry.write}`;

const checkApp = async (
  app: string,
  shared: Writers,
  functionsText: string,
): Promise<string[]> => {
  const appDir = join(ROOT, app);
  const sources = listFiles(appDir).map(parse);
  const external = findExportedWriters(sources, shared, false);
  const found = sources.flatMap((source) => scanFile(source, appDir, external));
  const listed = await readList(appDir);
  const listedKeys = new Set(listed.map(keyOf));
  const foundKeys = new Set(found.map(keyOf));
  const unlisted = found
    .filter((entry) => !listedKeys.has(keyOf(entry)))
    .map(
      (entry) =>
        `${appDir}/${entry.file}: ${entry.hook} starts an automatic write (${entry.write}) with no entry in ${appDir}/deviceWrites.ts. Declare it with a reason starting "server twin: <function or pass>", "first open", "device fact" or "tap", or move the work to the server (docs/conventions/cloud-functions.md "Work that must happen on time happens on the server").`,
    );
  const stale = listed
    .filter((entry) => !foundKeys.has(keyOf(entry)))
    .map(
      (entry) =>
        `${appDir}/deviceWrites.ts: stale entry ${entry.file} / ${entry.hook} / ${entry.write} matches no automatic write; delete it.`,
    );
  const badReasons = listed
    .filter((entry) => !REASON.test(entry.reason))
    .map(
      (entry) =>
        `${appDir}/deviceWrites.ts: ${entry.hook} / ${entry.write} has reason "${entry.reason}"; it must be "first open" or start with "server twin: ", "device fact: ", "tap: " or "known gap: " followed by what it is.`,
    );
  const missingTwins = listed
    .flatMap((entry) => {
      const twin = /^server twin: (\w+)/.exec(entry.reason)?.[1];
      return twin && !new RegExp(`\\b${twin}\\b`).test(functionsText)
        ? [{ entry, twin }]
        : [];
    })
    .map(
      ({ entry, twin }) =>
        `${appDir}/deviceWrites.ts: ${entry.hook} / ${entry.write} names server twin ${twin}, which nothing under functions/src defines or mentions.`,
    );
  const gaps = listed.filter((entry) =>
    entry.reason.startsWith('known gap:'),
  ).length;
  const tooMany =
    gaps > (KNOWN_GAP_CAP[app] ?? 0)
      ? [
          `${appDir}/deviceWrites.ts: ${gaps} known gaps, but only ${KNOWN_GAP_CAP[app] ?? 0} are allowed. A new automatic write needs a "server twin: <function or pass>", "first open", "device fact" or "tap" reason.`,
        ]
      : [];
  return [...unlisted, ...stale, ...badReasons, ...missingTwins, ...tooMany];
};

const main = async () => {
  const apps = readdirSync(ROOT).filter((name) =>
    statSync(join(ROOT, name)).isDirectory(),
  );
  const shared = findExportedWriters(
    SHARED_DIRS.flatMap(listFiles).map(parse),
    new Set(),
    true,
  );
  const functionsText = listFiles('functions/src')
    .map((path) => readFileSync(path, 'utf8'))
    .join('\n');
  const problems = (
    await Promise.all(apps.map((app) => checkApp(app, shared, functionsText)))
  ).flat();
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('device-writes: every automatic write on a device is declared.');
};

void main();
