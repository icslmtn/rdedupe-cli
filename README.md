# rdedupe-cli

`rdedupe` reads a JSONL file of model responses and groups the ones that say
basically the same thing. It is a small learning project: everything is plain
TypeScript on top of Node built-ins, so the whole pipeline fits in one sitting.

## Try it

```sh
node --experimental-strip-types src/cli.ts responses.jsonl --bucket 3
```

A record needs at least a `text` field:

```json
{"id": "r1", "model": "small", "text": "The capital of France is Paris."}
{"id": "r2", "model": "small", "text": "the capital of france is paris"}
{"id": "r3", "model": "small", "text": "Rust has no garbage collector"}
```

Output:

```
scanned 3 responses, 2 unique, 1 groups
group 1  keep r1  "The capital of France is Paris."
  dup r2  "the capital of france is paris"
```

## How it works

1. `normalizeText` lowercases and strips punctuation.
2. `buildShingles` turns the token list into 3-token windows.
3. `bandKeys` hashes each band of `--bucket` windows; that is the cheap
   candidate filter.
4. Candidates that share a band key are compared with Jaccard similarity, and a
   score at or above `--threshold` folds the record into the group.

## Options

| flag | default | meaning |
| --- | --- | --- |
| `--bucket` | `3` | shingles per band key |
| `--threshold` | `0.82` | Jaccard cut-off for a duplicate |
| `--limit` | `5` | duplicates printed per group |
| `--json` | off | print the whole result as JSON |

Exit code is `0` when the file parsed, `1` when a line was rejected, and `2`
for bad flags.

## Project layout

- `src/dedupe.ts` - normalization, hashing, similarity, grouping
- `src/cli.ts` - argument parsing and report formatting
- `tests/dedupe.test.ts` - node:test cases for both modules

## Tests

```sh
node --experimental-strip-types --test tests/
```

## Known limits

Band keys are exact, so a pair that shares no band never gets compared. Raising
`--bucket` makes the filter stricter; lowering it costs more comparisons.
