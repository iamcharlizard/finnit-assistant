/** Reading a tool's input strictly: anything off throws ToolInputError (the model sees it). */
import { isDay } from '@finnit/rules/advisor-math';
import { ToolInputError } from '../facts';

type Input = Record<string, unknown>;

export function optionalString(input: Input, key: string): string | undefined {
  const value = input[key];
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string')
    throw new ToolInputError(`${key} must be a string`);
  return value.trim();
}

export function requiredString(input: Input, key: string): string {
  const value = optionalString(input, key);
  if (!value) throw new ToolInputError(`${key} is required`);
  return value;
}

export function optionalNumber(
  input: Input,
  key: string,
  { min, max, integer }: { min?: number; max?: number; integer?: boolean } = {},
): number | undefined {
  const raw = input[key];
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ToolInputError(`${key} must be a number`);
  }
  if (integer && !Number.isInteger(value)) {
    throw new ToolInputError(`${key} must be a whole number`);
  }
  if (min !== undefined && value < min)
    throw new ToolInputError(`${key} must be at least ${min}`);
  if (max !== undefined && value > max)
    throw new ToolInputError(`${key} must be at most ${max}`);
  return value;
}

export function requiredNumber(
  input: Input,
  key: string,
  limits: { min?: number; max?: number; integer?: boolean } = {},
): number {
  const value = optionalNumber(input, key, limits);
  if (value === undefined) throw new ToolInputError(`${key} is required`);
  return value;
}

export function oneOf<T extends string>(
  input: Input,
  key: string,
  values: readonly T[],
  fallback?: T,
): T {
  const value = optionalString(input, key);
  if (value === undefined) {
    if (fallback !== undefined) return fallback;
    throw new ToolInputError(`${key} is required (${values.join(', ')})`);
  }
  if (!(values as readonly string[]).includes(value)) {
    throw new ToolInputError(`${key} must be one of: ${values.join(', ')}`);
  }
  return value as T;
}

export function optionalDay(input: Input, key: string): string | undefined {
  const value = optionalString(input, key);
  if (value === undefined) return undefined;
  if (!isDay(value))
    throw new ToolInputError(`${key} must be a date YYYY-MM-DD`);
  return value;
}

/**
 * A list of strings (an array, or one string with commas). With `values`,
 * each must be one of them; empty → undefined.
 */
export function optionalStringList<T extends string = string>(
  input: Input,
  key: string,
  { values, max = 20 }: { values?: readonly T[]; max?: number } = {},
): T[] | undefined {
  const raw = input[key];
  if (raw === undefined || raw === null || raw === '') return undefined;
  const list =
    typeof raw === 'string' ? raw.split(',') : Array.isArray(raw) ? raw : null;
  if (!list || list.some((v) => typeof v !== 'string')) {
    throw new ToolInputError(`${key} must be a list of strings`);
  }
  const clean = [
    ...new Set((list as string[]).map((v) => v.trim()).filter(Boolean)),
  ];
  if (clean.length === 0) return undefined;
  if (clean.length > max) {
    throw new ToolInputError(`${key} takes at most ${max} items`);
  }
  if (values) {
    const bad = clean.find((v) => !(values as readonly string[]).includes(v));
    if (bad !== undefined) {
      throw new ToolInputError(
        `${key}: "${bad}" is not one of: ${values.join(', ')}`,
      );
    }
  }
  return clean as T[];
}

export function optionalBoolean(
  input: Input,
  key: string,
): boolean | undefined {
  const value = input[key];
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 'false') return value === 'true';
  throw new ToolInputError(`${key} must be true or false`);
}
