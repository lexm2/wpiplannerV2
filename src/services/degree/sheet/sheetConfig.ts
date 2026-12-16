import {
  DEGREE_SHEET_CONFIG_VERSION,
  EMPTY_SHEET_CONFIG,
  type DegreeSheetConfig,
} from '../../../types/degree';

type Nested = Record<string, Record<string, string>>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Sheet id -> key -> text. */
const isNested = (value: unknown): value is Nested =>
  isObject(value) &&
  Object.values(value).every(
    texts =>
      isObject(texts) &&
      Object.values(texts).every(text => typeof text === 'string'),
  );

/**
 * The stored config, or null when it can't be read. Version 2 pinned courses
 * to the slots of the app's own copy of a sheet, which the PDF's boxes don't
 * match, so only its choice of sheet carries over ("workday" was a sheet the
 * app made up itself).
 */
export function readSheetConfig(data: unknown): DegreeSheetConfig | null {
  if (!isObject(data)) return null;
  const { schemaVersion, sheetId, placed, written } = data;
  if (sheetId !== null && typeof sheetId !== 'string') return null;
  if (schemaVersion === 2)
    return {
      ...EMPTY_SHEET_CONFIG,
      sheetId: sheetId === 'workday' ? null : sheetId,
    };
  if (
    schemaVersion !== DEGREE_SHEET_CONFIG_VERSION ||
    !isNested(placed) ||
    !isNested(written)
  )
    return null;
  return { schemaVersion, sheetId, placed, written } as DegreeSheetConfig;
}
