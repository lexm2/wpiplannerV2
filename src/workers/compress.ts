import LZString from 'lz-string';
import { setReplacer } from '../utils/jsonSerializer';

// The worker and the main-thread fallback both use this, so rows written in
// either mode read back the same.
export function compressSchedule(data: unknown): string {
  return LZString.compress(JSON.stringify(data, setReplacer));
}
