export const MATRIC_REGEX = /^[A-Z0-9][A-Z0-9/\-_.]{2,39}$/;
export const NG_PHONE = /^0[789][01]\d{8}$/;

/** Trim, upper-case and strip all whitespace so "abc/20 /001" and "ABC/20/001" are the same student. */
export const normalizeMatric = (v: string) => (v || '').trim().toUpperCase().replace(/\s+/g, '');

/** +234 8012345678 / 2348012345678 / 0801 234 5678  ->  08012345678 */
export const normalizePhone = (v: string) => {
  let p = (v || '').replace(/[\s\-()]/g, '');
  if (p.startsWith('+234')) p = '0' + p.slice(4);
  else if (p.startsWith('234') && p.length === 13) p = '0' + p.slice(3);
  return p;
};

export const toCents = (n: number | string | { toString(): string }) => Math.round(Number(n.toString()) * 100);

export interface PositionRule {
  name?: string;
  requiredLevel: number;
  minimumCGPA: number | string | { toString(): string };
}

/** requiredLevel is a MINIMUM level (200 accepts 200/300/400). CGPA must be >= minimum. */
export function checkEligibility(level: number, cgpa: number | string, pos: PositionRule) {
  const minCents = toCents(pos.minimumCGPA);
  const levelOk = level >= pos.requiredLevel;
  const cgpaOk = toCents(cgpa) >= minCents;
  const eligible = levelOk && cgpaOk;
  return {
    eligible,
    levelOk,
    cgpaOk,
    message: eligible
      ? 'Congratulations! You meet the eligibility requirements for this position.'
      : `Sorry, you are not eligible for this position. The minimum requirement is ${pos.requiredLevel} Level and ${(minCents / 100).toFixed(2)} CGPA.`,
  };
}

const csvSafe = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
};
export const toCsv = (headers: string[], rows: unknown[][]) =>
  '\uFEFF' + [headers.map(csvSafe).join(','), ...rows.map((r) => r.map(csvSafe).join(','))].join('\r\n');
