// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
interface Step {
  name?: string;
  run?: string;
  uses?: string;
  id?: string;
  if?: string;
  with?: Record<string, unknown>;
}
interface Job {
  if?: string;
  needs?: string | string[];
  permissions?: Record<string, string>;
  steps?: Step[];
}
const read = () =>
  parse(readFileSync('.github/workflows/pages.yml', 'utf8')) as {
    jobs: Record<string, Job>;
    on: Record<string, { inputs?: Record<string, unknown> }>;
  };
describe('staged same-run candidate migration', () => {
  it('exposes a main-only non-deploying build, then binds the actual uploaded artifact ID', () => {
    const workflow = read(),
      build = workflow.jobs.build;
    expect(workflow.on.workflow_dispatch?.inputs).toHaveProperty('migration_checks');
    expect(build?.if).toContain("github.ref == 'refs/heads/main'");
    expect(build?.if).toContain('inputs.deploy != true');
    expect(build?.permissions).toEqual({ contents: 'read' });
    const steps = build!.steps!;
    const commands = steps.map(({ run }) => run ?? '').join('\n');
    expect(commands.match(/npm run build:app/gu)).toHaveLength(1);
    expect(commands).toContain('release:flow -- freeze');
    expect(commands).toContain('release:flow -- candidate');
    const upload = steps.findIndex(({ id }) => id === 'candidate_files');
    const candidate = steps.findIndex(
      ({ name }) => name === 'Bind uploaded candidate to frozen checks',
    );
    expect(upload).toBeGreaterThan(-1);
    expect(candidate).toBeGreaterThan(upload);
    expect(steps[candidate]?.run).toContain('"$ARTIFACT_ID"');
    expect(steps.some(({ uses }) => uses?.includes('deploy-pages'))).toBe(false);
    expect(steps.some(({ uses }) => uses?.includes('upload-pages-artifact'))).toBe(false);
  });
  it('rejects mixed migration/deployment intent before either path starts', () => {
    const guard = read().jobs.resolve!.steps!.find(
      ({ name }) => name === 'Reject mixed migration and deploy modes',
    );
    expect(guard?.if).toContain('inputs.migration_checks == true');
    expect(guard?.if).toContain('inputs.deploy == true');
    expect(guard?.run).toBe('exit 1');
  });
});

it('isolates cross-run reads and forwards the fixed history member with the same-run baseline', () => {
  const { jobs } = read(),
    parent = jobs.candidate_parent!,
    build = jobs.build!;
  expect(parent.if).toBe(build.if);
  expect(parent.needs).toBe('resolve');
  expect(parent.permissions).toEqual({ contents: 'read', actions: 'read' });
  const steps = parent.steps!;
  const download = steps.findIndex((step) => step.name === 'Read pinned GitHub archives');
  expect(
    steps.slice(0, download).some((step) => step.run?.includes('release:flow -- baseline')),
  ).toBe(true);
  expect(steps[download]?.if).toBe("steps.history.outputs.needed == 'true'");
  expect(steps[download]?.run).toContain('--cap-drop ALL -e GH_TOKEN');
  expect(steps[download]?.run).not.toContain('npm');
  expect(steps.filter((step) => JSON.stringify(step).includes('GH_TOKEN'))).toHaveLength(1);
  expect(steps.find((step) => step.id === 'parent_inputs')?.with?.path).toBe(
    '.release-v2/baseline.json\n.release-v2/python-successor-history.json.gz\n',
  );
  expect(build.needs).toBe('candidate_parent');
  expect(
    build.steps?.find((step) => step.uses?.includes('actions/download-artifact'))?.with,
  ).toEqual({
    'artifact-ids': '${{ needs.candidate_parent.outputs.inputs_id }}',
    path: '.release-v2',
  });
  expect(build.steps?.find((step) => step.id === 'candidate_metadata')?.with?.path).toBe(
    '.release-v2',
  );
});
