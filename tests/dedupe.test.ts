import test from 'node:test';
import assert from 'node:assert/strict';
import { bandKeys, buildShingles, dedupe, jaccard, normalizeText, tokenize } from '../src/dedupe.ts';
import { formatReport, loadRecords, parseLine } from '../src/cli.ts';

test('normalizeText strips punctuation and case', () => {
  assert.equal(normalizeText('  Hello, World!!  '), 'hello world');
  assert.equal(normalizeText('---'), '');
});

test('tokenize handles empty input', () => {
  assert.deepEqual(tokenize('   '), []);
  assert.deepEqual(tokenize('one two'), ['one', 'two']);
});

test('buildShingles pads short inputs', () => {
  assert.deepEqual(buildShingles(['a', 'b']), ['a b']);
  assert.deepEqual(buildShingles(['a', 'b', 'c', 'd']), ['a b c', 'b c d']);
  assert.deepEqual(buildShingles([]), []);
});

test('bandKeys groups shingles into bands', () => {
  const shingles = ['a b c', 'b c d', 'c d e', 'd e f'];
  assert.equal(bandKeys(shingles, 2).length, 2);
  assert.equal(bandKeys([], 3)[0], 'empty');
  assert.deepEqual(bandKeys(['a b c'], 3), bandKeys(['a b c'], 3));
});

test('jaccard scores overlap', () => {
  assert.equal(jaccard(new Set(['a']), new Set(['a'])), 1);
  assert.equal(jaccard(new Set(['a']), new Set(['b'])), 0);
  assert.equal(jaccard(new Set(), new Set()), 1);
});

test('dedupe folds paraphrases into one group', () => {
  const records = [
    { id: 'r1', text: 'The capital of France is Paris.' },
    { id: 'r2', text: 'the capital of france is paris' },
    { id: 'r3', text: 'Rust has no garbage collector at all here' },
  ];
  const result = dedupe(records, { bucket: 3, threshold: 0.8 });
  assert.equal(result.total, 3);
  assert.equal(result.unique, 2);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].representative.id, 'r1');
  assert.equal(result.groups[0].duplicates[0].id, 'r2');
});

test('dedupe keeps every record when threshold is one', () => {
  const records = [
    { id: 'a', text: 'alpha beta gamma' },
    { id: 'b', text: 'alpha beta gamma delta' },
  ];
  const result = dedupe(records, { bucket: 1, threshold: 1 });
  assert.equal(result.unique, 2);
  assert.equal(result.groups.length, 0);
});

test('parseLine fills a fallback id and rejects empty text', () => {
  assert.equal(parseLine('{"text":"hi there"}', 4).id, 'line-5');
  assert.throws(() => parseLine('{"text":"  "}', 0), /non-empty text/);
});

test('loadRecords skips blanks and comments', () => {
  const raw = '# header\n{"id":"x","text":"alpha"}\n\n{"id":"y","text":"beta"}\n';
  const records = loadRecords(raw);
  assert.equal(records.length, 2);
  assert.deepEqual(records.map((record) => record.id), ['x', 'y']);
});

test('formatReport respects the limit', () => {
  const result = dedupe(
    [
      { id: 'r1', text: 'same text goes here now' },
      { id: 'r2', text: 'same text goes here now' },
      { id: 'r3', text: 'same text goes here now' },
    ],
    { bucket: 3, threshold: 0.9 },
  );
  const report = formatReport(result, 1);
  assert.match(report, /scanned 3 responses, 1 unique, 1 groups/);
  assert.match(report, /\.\.\. 1 more/);
});
