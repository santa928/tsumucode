// Bind the dispatch inputs to public GitHub and project data without checking out candidate files.
import { execFileSync } from 'node:child_process';
import { lstatSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const repository = 'santa928/tsumucode';
const verifier = '1ebe69f84df3a3992da8eda104498f15b15f53d9';
const mainRef = 'refs/heads/main';
const selectionTest = 'tests/unit/release/v2/movementBindingSelection.test.ts';
const movement = new Map([
  ['docs/quality/movement-v2.json', 4 * 1024 * 1024],
  ['docs/quality/movement-react-baseline-proof-v2.json', 64 * 1024],
]);

function requireMatch(condition, reason) {
  if (!condition) throw new Error(reason);
}

function validateIdentity(number, headSha, baseSha) {
  requireMatch(/^[1-9][0-9]{0,9}$/.test(String(number)), 'Invalid PR number');
  for (const sha of [headSha, baseSha])
    requireMatch(typeof sha === 'string' && /^[0-9a-f]{40}$/.test(sha), 'Invalid commit SHA');
}

function validateBranch(ref) {
  requireMatch(
    typeof ref === 'string' &&
      ref !== 'main' &&
      ref.length <= 240 &&
      /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(ref) &&
      !ref.includes('..') &&
      ref
        .split('/')
        .every((part) => part.length && !part.startsWith('.') && !part.endsWith('.lock')) &&
      !ref.endsWith('.'),
    'Invalid subject branch',
  );
}

export async function resolveSubject(number, headSha, baseSha, request = globalThis.fetch) {
  validateIdentity(number, headSha, baseSha);
  async function read(suffix) {
    const response = await request('https://api.github.com/repos/' + repository + suffix, {
      redirect: 'error',
      signal: globalThis.AbortSignal.timeout(15000),
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    requireMatch(response.ok, 'Public GitHub subject lookup failed');
    return response.json();
  }

  const [repo, pr] = await Promise.all([read(''), read('/pulls/' + number)]);
  requireMatch(
    repo.full_name === repository && repo.private === false && repo.default_branch === 'main',
    'Unexpected repository',
  );
  requireMatch(
    pr.number === Number(number) && pr.state === 'open',
    'PR is not open at the requested number',
  );
  requireMatch(
    pr.base?.repo?.full_name === repository &&
      pr.head?.repo?.full_name === repository &&
      pr.base.ref === 'main' &&
      pr.base.sha === baseSha &&
      pr.head.sha === headSha,
    'PR repository, base, or head differs from the requested identity',
  );
  const headRef = pr.head.ref;
  validateBranch(headRef);
  await Promise.all(
    [
      ['main', baseSha],
      [headRef, headSha],
    ].map(async ([branch, sha]) => {
      const result = await read(
        '/git/ref/heads/' + branch.split('/').map(encodeURIComponent).join('/'),
      );
      requireMatch(
        result.ref === 'refs/heads/' + branch &&
          result.object?.type === 'commit' &&
          result.object.sha === sha,
        'Live branch differs from the PR',
      );
    }),
  );
  return { number: Number(number), headSha, baseSha, headRef };
}

function exactDirectory(location) {
  const absolute = path.resolve(location);
  requireMatch(
    lstatSync(absolute).isDirectory() && realpathSync(absolute) === absolute,
    'Expected a real directory without symlinks',
  );
  return absolute;
}

function gitReader(gitDir) {
  const env = {
    PATH: '/usr/bin:/bin:/usr/local/bin',
    HOME: '/nonexistent',
    LC_ALL: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_NO_LAZY_FETCH: '1',
    GIT_ALLOW_PROTOCOL: '',
    GIT_TERMINAL_PROMPT: '0',
  };
  return (args, limit = 2 * 1024 * 1024) =>
    execFileSync(
      'git',
      [
        '--git-dir=' + gitDir,
        '--literal-pathspecs',
        '--no-pager',
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'core.fsmonitor=false',
        ...args,
      ],
      { env, maxBuffer: limit, timeout: 45000, stdio: ['ignore', 'pipe', 'pipe'] },
    );
}

// All Git reads operate on a trusted, dedicated full no-checkout clone. The verifier commit is
// fixed by the CLI; the parameter lets tests build a self-contained history with known objects.
export function projectReviewedTree(subject, clone, qualityCopy, reviewedCommit) {
  const { number, headSha, baseSha, headRef } = subject;
  validateIdentity(number, headSha, baseSha);
  validateBranch(headRef);
  requireMatch(/^[0-9a-f]{40}$/.test(reviewedCommit), 'Invalid verifier commit');
  const source = exactDirectory(clone);
  const gitDir = exactDirectory(path.join(source, '.git'));
  requireMatch(readdirSync(source).length === 1, 'Expected a dedicated no-checkout clone');
  for (const localDependency of [
    'shallow',
    'info/grafts',
    'objects/info/alternates',
    'objects/info/http-alternates',
  ]) {
    requireMatch(
      lstatSync(path.join(gitDir, localDependency), { throwIfNoEntry: false }) === undefined,
      'Unsupported external object source or history override',
    );
  }
  const out = exactDirectory(qualityCopy);
  requireMatch(
    out !== source && !out.startsWith(source + path.sep),
    'Data copy must be outside the clone',
  );
  for (const filename of movement.keys()) {
    requireMatch(
      lstatSync(path.join(out, path.basename(filename)), { throwIfNoEntry: false }) === undefined,
      'Movement output must come from a fresh verifier quality copy',
    );
  }
  const git = gitReader(gitDir);
  const text = (args) => git(args).toString('utf8').trimEnd();
  const origin = text(['config', '--local', '--get', 'remote.origin.url']);
  requireMatch(
    ['https://github.com/' + repository, 'https://github.com/' + repository + '.git'].includes(
      origin,
    ),
    'Unexpected clone origin',
  );
  requireMatch(text(['rev-parse', '--is-shallow-repository']) === 'false', 'Full history required');
  for (const [ref, expected] of [
    [mainRef, baseSha],
    ['refs/remotes/origin/' + headRef, headSha],
    ['refs/pull/' + number + '/head', headSha],
  ]) {
    requireMatch(
      text(['show-ref', '--hash', '--verify', ref]) === expected &&
        text(['cat-file', '-t', expected]) === 'commit',
      'Fetched refs differ from the reviewed subject',
    );
  }
  git(['merge-base', '--is-ancestor', reviewedCommit, headSha]);
  // It is never projected or executed. Bind even an unchanged/reverted candidate to main.
  const trustedTest = text(['ls-tree', baseSha, '--', selectionTest]);
  requireMatch(
    /^100644 blob [0-9a-f]{40}\t/.test(trustedTest) &&
      text(['ls-tree', headSha, '--', selectionTest]) === trustedTest,
    'Movement selection test differs from trusted main',
  );
  const diff = git([
    'diff-tree',
    '-r',
    '--raw',
    '-z',
    '--no-commit-id',
    '--no-renames',
    '--no-ext-diff',
    '--no-textconv',
    '--ignore-submodules=none',
    '--abbrev=40',
    reviewedCommit,
    headSha,
  ]);
  const records = new globalThis.TextDecoder('utf-8', { fatal: true }).decode(diff).split('\0');
  requireMatch(records.pop() === '' && records.length % 2 === 0, 'Invalid Git tree delta');
  const files = [];
  for (let i = 0; i < records.length; i += 2) {
    const filename = records[i + 1];
    if (filename === selectionTest) {
      requireMatch(
        /^:100644 100644 [0-9a-f]{40} [0-9a-f]{40} M$/.test(records[i]),
        'Unexpected movement selection test change',
      );
      continue;
    }
    const entry = /^:000000 100644 0{40} ([0-9a-f]{40}) A$/.exec(records[i]);
    requireMatch(entry !== null, 'Only new ordinary files may differ from the reviewed verifier');
    const oid = entry[1];
    const limit = movement.get(filename);
    if (limit === undefined) {
      const tooling =
        filename === '.github/workflows/pr-movement-preflight.yml' ||
        /^scripts\/preflight\/(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(
          filename,
        );
      requireMatch(
        tooling &&
          text(['ls-tree', baseSha, '--', filename]) === '100644 blob ' + oid + '\t' + filename,
        'Unexpected difference outside reviewed data and trusted main tooling',
      );
      continue;
    }
    const size = Number(text(['cat-file', '-s', oid]));
    requireMatch(
      Number.isSafeInteger(size) &&
        size >= 0 &&
        size <= limit &&
        text(['cat-file', '-t', oid]) === 'blob',
      'Invalid movement object type or size',
    );
    const bytes = git(['cat-file', 'blob', oid], limit + 1);
    requireMatch(bytes.length === size, 'Movement blob size changed');
    files.push({ filename, bytes });
  }
  // Pin the readonly consumer's Git identity without writing an index or materializing a worktree.
  git(['update-ref', '--no-deref', 'HEAD', headSha]);
  requireMatch(text(['rev-parse', '--verify', 'HEAD']) === headSha, 'Detached HEAD mismatch');
  for (const { filename, bytes } of files)
    writeFileSync(path.join(out, path.basename(filename)), bytes, { flag: 'wx', mode: 0o644 });
  return { ...subject, files: files.map(({ filename }) => filename) };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const [operation, number, headSha, baseSha, headRef, clone, qualityCopy] = process.argv.slice(2);
  try {
    let result;
    if (operation === 'resolve' && process.argv.length === 6) {
      result = await resolveSubject(number, headSha, baseSha);
    } else if (operation === 'project' && process.argv.length === 9) {
      validateIdentity(number, headSha, baseSha);
      result = projectReviewedTree(
        { number: Number(number), headSha, baseSha, headRef },
        clone,
        qualityCopy,
        verifier,
      );
    } else {
      throw new Error(
        'Expected resolve PR HEAD MAIN or project PR HEAD MAIN HEAD_REF CLONE QUALITY_COPY',
      );
    }
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    // Subprocess errors can include untrusted Git text. Keep external failure output bounded.
    globalThis.console.error(
      error instanceof Error && !('status' in error)
        ? error.message
        : 'Subject Git verification failed',
    );
    process.exitCode = 1;
  }
}
