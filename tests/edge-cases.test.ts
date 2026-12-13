import test from 'node:test';
import assert from 'node:assert/strict';
import { bandKeys, dedupe, jaccard } from '../src/dedupe.ts';
import { parseCliArgs } from '../src/cli.ts';

test('parseCliArgs reads defaults for a bare file', () => {
  const options = parseCliArgs(['responses.jsonl']);
  assert.equal(options.file, 'responses.jsonl');
  assert.equal(options.bucket, 3);
  assert.equal(options.json, false);
});

test('parseCliArgs rejects a zero bucket', () => {
  assert.throws(() => parseCliArgs(['x.jsonl', '--bucket', '0']), /positive integer/);
});

test('parseCliArgs rejects an out of range threshold', () => {
  assert.throws(() => parseCliArgs(['x.jsonl', '--threshold', '1.4']), /between 0 and 1/);
});

test('dedupe treats empty texts as one group', () => {
  const result = dedupe(
    [
      { id: 'a', text: '' },
      { id: 'b', text: '...' },
    ],
    { bucket: 2, threshold: 0.9 },
  );
  assert.equal(result.total, 2);
  assert.equal(result.unique, 1);
  assert.equal(jaccard(new Set(), new Set()), 1);
  assert.equal(bandKeys([], 2)[0], 'empty');
});
