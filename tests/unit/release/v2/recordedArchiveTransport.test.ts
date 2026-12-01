// @vitest-environment node
import { expect, it } from 'vitest';
import {
  archiveLocation,
  archives,
  checkArchiveMetadata,
} from '../../../../scripts/release/v2/recordedArchiveTransport';

// Public GitHub metadata of candidate-metadata-42929117936-1.
const row = {
  id: 13816160734,
  name: 'candidate-metadata-42929117936-1',
  size_in_bytes: 693996,
  url: 'https://api.github.com/repos/santa928/tsumucode/actions/artifacts/13816160734',
  archive_download_url:
    'https://api.github.com/repos/santa928/tsumucode/actions/artifacts/13816160734/zip',
  expired: false,
  expires_at: '2027-02-09T00:09:35Z',
  digest: 'sha256:d027d2a742ff6106ef42575651fc68f86813329cb7006756229af1b92b591729',
  workflow_run: {
    id: 42929117936,
    repository_id: 1303564490,
    head_repository_id: 1303564490,
    head_branch: 'main',
    head_sha: 'b9306eb3414e69a2068603cfdbf2706ebe4e9284',
  },
};
const beforeExpiry = Date.parse(row.expires_at) - 1;
it('requires the pinned unexpired GitHub row, repo, source, run and artifact bytes', () => {
  expect(() => {
    checkArchiveMetadata(archives[0], row, beforeExpiry);
  }).not.toThrow();
  for (const field of Object.keys(row)) {
    expect(() => {
      checkArchiveMetadata(archives[0], { ...row, [field]: null }, beforeExpiry);
    }).toThrow();
  }
  for (const field of Object.keys(row.workflow_run)) {
    expect(() => {
      checkArchiveMetadata(
        archives[0],
        { ...row, workflow_run: { ...row.workflow_run, [field]: null } },
        beforeExpiry,
      );
    }).toThrow();
  }
  expect(() => {
    checkArchiveMetadata(archives[1], row, beforeExpiry);
  }).toThrow();
  expect(() => {
    checkArchiveMetadata(archives[0], row, beforeExpiry + 1);
  }).toThrow();
});
it('permits only an HTTPS GitHub artifact storage redirect', () => {
  expect(archiveLocation('https://results.blob.core.windows.net/object').hostname).toBe(
    'results.blob.core.windows.net',
  );
  for (const url of [
    null,
    'https://elsewhere.test/blob',
    'http://results.blob.core.windows.net/object',
    'https://results.blob.core.windows.net:8080/blob',
    'https://user@results.blob.core.windows.net/blob',
    'https://results.blob.core.windows.net.example.org/blob',
  ])
    expect(() => archiveLocation(url)).toThrow();
});
