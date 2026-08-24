/**
 * Pure helpers for response deduplication: normalization, shingling,
 * band keys and Jaccard grouping. No I/O happens in this module.
 */

export interface ResponseRecord {
  id: string;
  text: string;
  model?: string;
  prompt?: string;
}

export interface DedupeOptions {
  bucket: number;
  threshold: number;
}

export interface DuplicateGroup {
  representative: ResponseRecord;
  duplicates: ResponseRecord[];
  worstSimilarity: number;
}

export interface DedupeResult {
  total: number;
  unique: number;
  groups: DuplicateGroup[];
  kept: ResponseRecord[];
}

export const SHINGLE_SIZE = 3;
export const DEFAULT_THRESHOLD = 0.82;

export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function tokenize(text: string): string[] {
  const normalized = normalizeText(text);
  return normalized.length === 0 ? [] : normalized.split(' ');
}

export function buildShingles(tokens: string[], size: number = SHINGLE_SIZE): string[] {
  if (tokens.length === 0) return [];
  if (tokens.length <= size) return [tokens.join(' ')];
  const shingles: string[] = [];
  for (let i = 0; i + size <= tokens.length; i += 1) {
    shingles.push(tokens.slice(i, i + size).join(' '));
  }
  return shingles;
}

export function hash32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function bandKeys(shingles: string[], bandSize: number): string[] {
  const size = Math.max(1, Math.trunc(bandSize));
  if (shingles.length === 0) return ['empty'];
  const keys: string[] = [];
  for (let i = 0; i + size <= shingles.length; i += size) {
    keys.push(hash32(shingles.slice(i, i + size).join('\u0001')));
  }
  if (keys.length === 0) keys.push(hash32(shingles.join('\u0001')));
  return Array.from(new Set(keys));
}

export function jaccard(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 && right.size === 0) return 1;
  let shared = 0;
  for (const item of left) {
    if (right.has(item)) shared += 1;
  }
  const union = left.size + right.size - shared;
  return union === 0 ? 1 : shared / union;
}

export function dedupe(records: ResponseRecord[], options: DedupeOptions): DedupeResult {
  const bandSize = Math.max(1, Math.trunc(options.bucket));
  const threshold = Number.isFinite(options.threshold) ? options.threshold : DEFAULT_THRESHOLD;
  const buckets = new Map<string, number[]>();
  const representatives: ResponseRecord[] = [];
  const signatures: Set<string>[] = [];
  const groups: DuplicateGroup[] = [];
  const groupByIndex = new Map<number, DuplicateGroup>();
  const kept: ResponseRecord[] = [];

  for (const record of records) {
    const shingles = buildShingles(tokenize(record.text));
    const signature = new Set(shingles);
    const keys = bandKeys(shingles, bandSize);
    let matchIndex = -1;
    let bestScore = 0;

    for (const key of keys) {
      for (const index of buckets.get(key) ?? []) {
        const score = jaccard(signature, signatures[index]);
        if (score >= threshold && score > bestScore) {
          bestScore = score;
          matchIndex = index;
        }
      }
    }

    if (matchIndex === -1) {
      const index = representatives.length;
      representatives.push(record);
      signatures.push(signature);
      for (const key of keys) {
        const list = buckets.get(key) ?? [];
        list.push(index);
        buckets.set(key, list);
      }
      kept.push(record);
      continue;
    }

    const group = groupByIndex.get(matchIndex);
    if (group) {
      group.duplicates.push(record);
      group.worstSimilarity = Math.min(group.worstSimilarity, bestScore);
    } else {
      const created: DuplicateGroup = {
        representative: representatives[matchIndex],
        duplicates: [record],
        worstSimilarity: bestScore,
      };
      groupByIndex.set(matchIndex, created);
      groups.push(created);
    }
  }

  return { total: records.length, unique: kept.length, groups, kept };
}
