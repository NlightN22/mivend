// "-12.50" with 2 digits is -1250; null when the text is not a plain decimal with at most that many fraction digits.
export function decimalToUnits(text: string, digits: number): number | null {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
    if (!match || (match[3]?.length ?? 0) > digits) return null;
    const units = Number(`${match[2]}${(match[3] ?? '').padEnd(digits, '0')}`);
    if (!Number.isSafeInteger(units)) return null;
    return match[1] ? -units : units;
}
