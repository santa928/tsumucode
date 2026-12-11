// @vitest-environment node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'vitest';
import { projectReviewedTree, resolveSubject } from './subject.mjs';

const repository = 'santa928/tsumucode';
const headSha = 'a'.repeat(40);
const baseSha = 'b'.repeat(40);
const headRef = 'work/candidate';
const subject = { number: 302, headSha, baseSha, headRef };
const selectionTest = 'tests/unit/release/v2/movementBindingSelection.test.ts';
const declaration = 'docs/quality/movement-v2.json';
const proof = 'docs/quality/movement-react-baseline-proof-v2.json';

function api(tweak = () => {}) {
  const repo = { full_name: repository, private: false, default_branch: 'main' };
  const records = new Map([
    ['', repo],
    [
      '/pulls/302',
      {
        number: 302,
        state: 'open',
        base: { repo, ref: 'main', sha: baseSha },
        head: { repo, ref: headRef, sha: headSha },
      },
    ],
    ['/git/ref/heads/main', { ref: 'refs/heads/main', object: { type: 'commit', sha: baseSha } }],
    [
      '/git/ref/heads/work/candidate',
      { ref: 'refs/heads/work/candidate', object: { type: 'commit', sha: headSha } },
    ],
  ]);
  tweak(records);
  return (url, options) => {
    const root = 'https://api.github.com/repos/' + repository;
    assert.ok(url.startsWith(root));
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, undefined);
    const value = records.get(url.slice(root.length));
    assert.ok(value);
    return Promise.resolve({ ok: true, json: () => value });
  };
}

test('binds the open same-repository PR and both live branch refs', async () => {
  assert.deepEqual(await resolveSubject('302', headSha, baseSha, api()), subject);
  for (const change of [
    (rows) => {
      rows.get('').private = true;
    },
    (rows) => {
      rows.get('').default_branch = 'release';
    },
    (rows) => {
      rows.get('/pulls/302').number = 303;
    },
    (rows) => {
      rows.get('/pulls/302').state = 'closed';
    },
    (rows) => {
      rows.get('/pulls/302').head.repo = { full_name: 'other/tsumucode' };
    },
    (rows) => {
      rows.get('/pulls/302').base.ref = headRef;
    },
    (rows) => {
      rows.get('/pulls/302').head.ref = '../unsafe';
    },
    (rows) => {
      rows.get('/pulls/302').base.sha = headSha;
    },
    (rows) => {
      rows.get('/git/ref/heads/main').object.sha = headSha;
    },
    (rows) => {
      rows.get('/git/ref/heads/work/candidate').object.sha = baseSha;
    },
  ]) {
    await assert.rejects(resolveSubject('302', headSha, baseSha, api(change)));
  }
});

function fixture(t, changes) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'preflight-subject-'));
  t.onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const src = path.join(root, 'source');
  const clone = path.join(root, 'clone');
  const quality = path.join(root, 'quality');
  mkdirSync(src);
  mkdirSync(quality);
  // The fixture owns its repositories. Compose's GIT_DIR selects the outer checkout.
  const env = { PATH: '/usr/bin:/bin', HOME: root, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (cwd, ...args) =>
    execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env }).trim();
  const file = (name, content) => {
    mkdirSync(path.dirname(path.join(src, name)), { recursive: true });
    writeFileSync(path.join(src, name), content);
  };
  const commit = () => {
    git(src, 'add', '-A');
    git(
      src,
      '-c',
      'user.name=fixture',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '--allow-empty',
      '-qm',
      'fixture',
    );
    return git(src, 'rev-parse', 'HEAD');
  };
  git(src, 'init', '-q', '-b', 'main');
  file('entry.js', 'original');
  file(selectionTest, 'previous test');
  const verifier = commit();
  file(selectionTest, 'main-reviewed test');
  file('scripts/preflight/subject.mjs', 'trusted');
  const main = commit();
  git(src, 'switch', '-qc', headRef);
  changes({ file, src });
  const head = commit();
  git(root, 'clone', '-q', '--no-checkout', '--no-local', '-b', 'main', src, clone);
  git(clone, 'remote', 'set-url', 'origin', 'https://github.com/' + repository + '.git');
  git(clone, 'update-ref', 'refs/pull/302/head', head);
  return { clone, quality, git, verifier, args: { ...subject, headSha: head, baseSha: main } };
}

test('detaches the empty checkout and copies only the two data blobs, preserving bytes', (t) => {
  const f = fixture(t, ({ file }) => {
    file(declaration, '{}\n');
    file(proof, '[]\n');
  });
  projectReviewedTree(f.args, f.clone, f.quality, f.verifier);
  assert.throws(() => readFileSync(path.join(f.quality, path.basename(selectionTest))));
  assert.equal(f.git(f.clone, 'rev-parse', 'HEAD'), f.args.headSha);
  assert.throws(() => f.git(f.clone, 'symbolic-ref', '-q', 'HEAD'));
  assert.throws(() => readFileSync(path.join(f.clone, 'entry.js')));
  assert.equal(readFileSync(path.join(f.quality, path.basename(declaration)), 'utf8'), '{}\n');
  assert.equal(readFileSync(path.join(f.quality, path.basename(proof)), 'utf8'), '[]\n');
});

test('allows missing movement and proof-only subjects for downstream evaluation', (t) => {
  for (const op of [() => {}, ({ file }) => file(proof, '{}')]) {
    const f = fixture(t, op);
    projectReviewedTree(f.args, f.clone, f.quality, f.verifier);
  }
});

test('rejects modified code, untrusted tooling bytes, symlinks, oversized proof and ref drift', (t) => {
  for (const op of [
    ({ file }) => file('entry.js', 'changed'),
    ({ file }) => file(selectionTest, 'unreviewed test'),
    ({ file }) => file(selectionTest, 'previous test'),
    ({ src }) => chmodSync(path.join(src, selectionTest), 0o755),
    ({ src }) => rmSync(path.join(src, selectionTest)),
    ({ file }) => file(selectionTest + '.other', 'main-reviewed test'),
    ({ file }) => file('scripts/preflight/subject.mjs', 'changed'),
    ({ file, src }) => {
      file(declaration, '{}');
      symlinkSync('movement-v2.json', path.join(src, proof));
    },
    ({ file }) => file(proof, ' '.repeat(65537)),
  ]) {
    const f = fixture(t, op);
    assert.throws(() => projectReviewedTree(f.args, f.clone, f.quality, f.verifier));
  }
  const f = fixture(t, () => {});
  f.git(f.clone, 'update-ref', 'refs/pull/302/head', f.verifier);
  assert.throws(() => projectReviewedTree(f.args, f.clone, f.quality, f.verifier));
});

test('rejects a projection directory containing stale movement or a dangling link', (t) => {
  for (const name of [proof, declaration]) {
    const f = fixture(t, () => {});
    symlinkSync('missing', path.join(f.quality, path.basename(name)));
    assert.throws(() => projectReviewedTree(f.args, f.clone, f.quality, f.verifier));
  }
});
