import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { dedupe, DEFAULT_THRESHOLD, type DedupeResult, type ResponseRecord } from './dedupe.ts';

const HELP = [
  'usage: rdedupe <responses.jsonl> [--bucket 3] [--threshold 0.82] [--limit 5] [--json]',
  '',
  'Groups model responses that are near-duplicates of each other.',
].join('\n');

export interface CliOptions {
  file: string;
  bucket: number;
  threshold: number;
  limit: number;
  json: boolean;
}

export function parseLine(line: string, index: number): ResponseRecord {
  const parsed = JSON.parse(line) as Record<string, unknown>;
  const text = parsed.text;
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error(`line ${index + 1}: expected a non-empty text field`);
  }
  const record: ResponseRecord = {
    id: typeof parsed.id === 'string' && parsed.id.length > 0 ? parsed.id : `line-${index + 1}`,
    text,
  };
  if (typeof parsed.model === 'string') record.model = parsed.model;
  if (typeof parsed.prompt === 'string') record.prompt = parsed.prompt;
  return record;
}

export function loadRecords(raw: string): ResponseRecord[] {
  const records: ResponseRecord[] = [];
  const lines = raw.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    records.push(parseLine(line, i));
  }
  return records;
}

export function formatReport(result: DedupeResult, limit: number): string {
  const lines: string[] = [
    `scanned ${result.total} responses, ${result.unique} unique, ${result.groups.length} groups`,
  ];
  result.groups.forEach((group, index) => {
    lines.push(`group ${index + 1}  keep ${group.representative.id}  "${group.representative.text}"`);
    for (const duplicate of group.duplicates.slice(0, limit)) {
      lines.push(`  dup ${duplicate.id}  "${duplicate.text}"`);
    }
    if (group.duplicates.length > limit) {
      lines.push(`  ... ${group.duplicates.length - limit} more`);
    }
  });
  return lines.join('\n');
}

export function parseCliArgs(argv: string[]): CliOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      bucket: { type: 'string', default: '3' },
      threshold: { type: 'string', default: String(DEFAULT_THRESHOLD) },
      limit: { type: 'string', default: '5' },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) throw new Error(HELP);
  const file = positionals[0];
  if (!file) throw new Error(`missing input file\n\n${HELP}`);
  const bucket = Number.parseInt(values.bucket, 10);
  const threshold = Number.parseFloat(values.threshold);
  const limit = Number.parseInt(values.limit, 10);
  if (!Number.isInteger(bucket) || bucket < 1) throw new Error('--bucket must be a positive integer');
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) throw new Error('--threshold must be between 0 and 1');
  if (!Number.isInteger(limit) || limit < 0) throw new Error('--limit must be zero or greater');
  return { file, bucket, threshold, limit, json: Boolean(values.json) };
}

export function main(argv: string[]): number {
  let options: CliOptions;
  try {
    options = parseCliArgs(argv);
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 2;
  }
  try {
    const raw = readFileSync(options.file, 'utf8');
    const result = dedupe(loadRecords(raw), { bucket: options.bucket, threshold: options.threshold });
    const body = options.json ? JSON.stringify(result, null, 2) : formatReport(result, options.limit);
    process.stdout.write(`${body}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
