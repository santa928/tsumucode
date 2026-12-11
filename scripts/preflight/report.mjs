import console from 'node:console';
import process from 'node:process';
import { readFileSync, statSync } from 'node:fs';

const digest = /^[0-9a-f]{64}$/u;
const commit = /^[0-9a-f]{40}$/u;
const [file, exitStatus, base, head] = process.argv.slice(2);
let accepted = false;
try {
  if (statSync(file).size > 600 || !commit.test(base) || !commit.test(head)) throw Error();
  const result = JSON.parse(readFileSync(file, 'utf8'));
  const schemas = {
    'missing-original-proof': ['incomplete'],
    'missing-declaration': ['incomplete', 'predecessorDigest'],
    'prepared-content': ['passed', 'predecessorDigest', 'preparationDigest'],
    verification: ['failed'],
  };
  if (typeof result?.stage !== 'string' || !Object.hasOwn(schemas, result.stage)) throw Error();
  const [verdict, ...fields] = schemas[result.stage];
  if (
    result.verdict !== verdict ||
    Object.keys(result).length !== fields.length + 2 ||
    fields.some((key) => typeof result[key] !== 'string' || !digest.test(result[key])) ||
    exitStatus !== (verdict === 'passed' ? '0' : '1')
  )
    throw Error();
  console.log(
    JSON.stringify({
      base,
      head,
      verdict,
      stage: result.stage,
      ...Object.fromEntries(fields.map((key) => [key, result[key]])),
    }),
  );
  accepted = verdict === 'passed';
} catch {
  console.error('Invalid preflight result');
}
process.exitCode = accepted ? 0 : 1;
