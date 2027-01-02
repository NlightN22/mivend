export function isoToDisplay(iso: string): string {
    if (!/^\d{4}-\d{2}$/.test(iso)) return '';
    const [y, m] = iso.split('-');
    return `${m}.${y}`;
}

export function maskMonth(raw: string): string {
    const digits = raw.replace(/\D/g, '').slice(0, 6);
    return digits.length <= 2 ? digits : `${digits.slice(0, 2)}.${digits.slice(2)}`;
}

// Null while incomplete or not a real month (13.2027 is rejected, not rolled forward).
export function parseMaskedMonth(masked: string): string | null {
    const digits = masked.replace(/\D/g, '');
    if (digits.length !== 6) return null;
    const month = Number(digits.slice(0, 2));
    const year = Number(digits.slice(2));
    if (month < 1 || month > 12 || year < 1) return null;
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function currentMonth(now = new Date()): string {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function monthOf(year: number, month: number): string {
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

// ISO year-months compare as strings; an empty bound is open.
export function isMonthAllowed(value: string, min?: string, max?: string): boolean {
    return (!min || value >= min) && (!max || value <= max);
}

export function monthNames(locale: string): string[] {
    const fmt = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => fmt.format(new Date(Date.UTC(2000, i, 1))));
}
