const DAY_MS = 86_400_000;
const SCALE = 6;

const dayStart = (value: Date): number => Math.floor(value.getTime() / DAY_MS) * DAY_MS;

// The window of the same length as the terms that ends where they start, or today if they start later.
export function previousPeriod(
    validFrom: Date,
    validTo: Date,
    now: Date = new Date(),
): { from: Date; to: Date } {
    const length = dayStart(validTo) - dayStart(validFrom) + DAY_MS;
    const end = Math.min(dayStart(validFrom), dayStart(now));
    return { from: new Date(end - length), to: new Date(end) };
}

// percent of a decimal string, to two places, half away from zero; integers only, never floats.
export function percentOf(amount: string, percent: number): string {
    const [whole, fraction = ''] = amount.replace('-', '').split('.');
    const units = BigInt(whole + fraction.padEnd(SCALE, '0').slice(0, SCALE)) * BigInt(percent);
    const divisor = BigInt(10) ** BigInt(SCALE);
    const cents = (units + divisor / BigInt(2)) / divisor;
    const text = cents.toString().padStart(3, '0');
    const sign = amount.startsWith('-') && cents > BigInt(0) ? '-' : '';
    return `${sign}${text.slice(0, -2)}.${text.slice(-2)}`;
}

// The product facets the analytics slice request can express; any other choice counts all products.
export function productScope(
    facetCode: string | null | undefined,
    facetValueCode: string | null | undefined,
): { manufacturerId: string | null; productCategoryId: string | null; narrowed: boolean } {
    const manufacturerId = facetCode === 'manufacturer' ? (facetValueCode ?? null) : null;
    const productCategoryId = facetCode === 'category' ? (facetValueCode ?? null) : null;
    const narrowed = !facetValueCode || !!manufacturerId || !!productCategoryId;
    return { manufacturerId, productCategoryId, narrowed };
}
