/**
 * Strict objects whose unknown-key errors say where the key belongs. Models
 * calling the MCP tools put arguments one level off ("earliestStart" inside
 * filters, "query" at the top level), and zod's bare 'Unrecognized key:
 * "earliestStart"' left them guessing.
 */
import * as z from 'zod';
import { closestMatches } from '../utils/editDistance';
import { DayOfWeek } from '../types/types';

/**
 * `values` taken in any case ("b" for B, "online" for Online), as the
 * filters themselves compare them; the JSON Schema still lists the enum.
 */
export function caseless<const T extends readonly [string, ...string[]]>(
  values: T,
) {
  // Built on z.string(), not z.preprocess: zod counts a preprocess step as
  // "optional on input", which dropped the field from `required` in the
  // exported JSON Schema (the MCP tool's inputSchema) although the enum
  // behind it rejects undefined. The meta puts the enum back into the export.
  return z
    .string()
    .meta({ enum: [...values] })
    .transform(v => {
      const want = v.trim().toLowerCase();
      return values.find(x => x.toLowerCase() === want) ?? v;
    })
    .pipe(z.enum(values));
}

/** Weekday letters in any case: "t" is Tuesday. */
export const DaySchema = caseless(
  Object.values(DayOfWeek) as [DayOfWeek, ...DayOfWeek[]],
);

/** An academic year by its fall year, within reason. */
export const FallYearSchema = z.number().int().min(2000).max(2100);

/** The object shape under optional, default, pipe and array wrappers. */
function shapeOf(schema: unknown): Record<string, unknown> | null {
  if (schema instanceof z.ZodObject) return schema.shape;
  if (schema instanceof z.ZodPipe) return shapeOf(schema.in);
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodDefault ||
    schema instanceof z.ZodArray ||
    schema instanceof z.ZodNullable
  )
    return shapeOf(schema.unwrap());
  return null;
}

/** Every key of `schema` and its nested objects, by dotted path. */
function keyPaths(
  schema: unknown,
  prefix = '',
  paths = new Map<string, string[]>(),
): Map<string, string[]> {
  const shape = shapeOf(schema);
  if (!shape) return paths;
  for (const [key, child] of Object.entries(shape)) {
    const path = prefix ? `${prefix}.${key}` : key;
    paths.set(key, [...(paths.get(key) ?? []), path]);
    keyPaths(child, path, paths);
  }
  return paths;
}

function unknownKeysMessage(
  issue: z.core.$ZodInternalIssue<z.core.$ZodIssueUnrecognizedKeys>,
  root: (() => unknown) | undefined,
): string {
  const where = issue.path?.length ? issue.path.join('.') : '';
  const here = where ? `in ${where}` : 'at the top level';
  const accepted = Object.keys(shapeOf(issue.inst) ?? {});
  const paths = root ? keyPaths(root()) : new Map<string, string[]>();
  const notes = issue.keys.map(key => {
    const homes = (paths.get(key) ?? []).filter(
      p => p !== (where ? `${where}.${key}` : key),
    );
    if (homes.length) {
      return `"${key}" does not go ${here}; it goes in ${homes.join(' or ')}.`;
    }
    const close = closestMatches(key, accepted, { limit: 3, max: 1 });
    return `Unknown key "${key}" ${here}${close.length ? `; did you mean "${close[0]}"?` : '.'}`;
  });
  return `${notes.join(' ')} Accepted ${here}: ${accepted.join(', ')}.`;
}

/**
 * z.strictObject whose unknown-key error names the accepted keys and, when
 * the key belongs elsewhere in `root` (the whole input schema), its place.
 */
export function strictObject<S extends z.core.$ZodLooseShape>(
  shape: S,
  root?: () => unknown,
  base?: z.ZodObject,
) {
  const schema = z.strictObject(shape, {
    error: issue =>
      issue.code === 'unrecognized_keys'
        ? unknownKeysMessage(issue, root)
        : undefined,
  });
  // Preserve the registry object's own refinements when using its shape unchanged.
  if (!base) return schema;
  return schema.clone({
    ...base.strict().def,
    shape: schema.shape,
    error: schema.def.error,
  });
}
