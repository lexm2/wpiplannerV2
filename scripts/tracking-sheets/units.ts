/** Units are tracked in twelfths because the sheets use thirds and twelfths. */
const PER_UNIT = 12;

/** "1/3" is 4, "1/12" is 1; null when the label is not a plain fraction. */
export function labelTwelfths(label: string): number | null {
  const m = /^(\d+)\/(\d+)$/.exec(label.trim());
  if (!m) return null;
  const twelfths = (Number(m[1]) * PER_UNIT) / Number(m[2]);
  return Number.isInteger(twelfths) ? twelfths : null;
}

/** 1/3 unit is 3 credits (Workday), so a twelfth is 0.75. */
export function twelfthsToCredits(twelfths: number): number {
  return twelfths * 0.75;
}

/**
 * The amount a section header states: "6/3 units", "3 2/3 units",
 * "4 WPE classes = 1/3 unit", "6 units, including MQP". Null when the header
 * states none ("if needed to fulfill 15/3").
 */
export function headerTwelfths(raw: string): number | null {
  const bare = /^\s*(\d+\/\d+)\s*$/.exec(raw);
  if (bare) return labelTwelfths(bare[1]);
  const m = /(\d+\s+\d+\/\d+|\d+\/\d+|\d+)[*†]*\s*units?\b/i.exec(raw);
  if (!m) return null;
  const parts = m[1].split(/\s+/);
  let total = 0;
  for (const part of parts) {
    if (part.includes('/')) {
      const t = labelTwelfths(part);
      if (t === null) return null;
      total += t;
    } else {
      total += Number(part) * PER_UNIT;
    }
  }
  return total;
}
