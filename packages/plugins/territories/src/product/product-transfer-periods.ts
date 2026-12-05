// Periods per product as Postgres prints a date multirange: `{[from,to),[from,)}`, merged and ordered.
export type ProductPeriods = ReadonlyMap<number, string>;

const OPEN = '9999-99-99';

const parse = (multirange: string | undefined): Array<[string, string]> =>
    [...(multirange ?? '').matchAll(/\[([^,]*),([^)]*)\)/g)].map(m => [m[1], m[2] || OPEN]);

// Every day of `inner` is a day of `outer`; merged ranges let one outer range hold each inner one.
export function covers(outer: string | undefined, inner: string | undefined): boolean {
    const ranges = parse(outer);
    return parse(inner).every(([from, to]) => ranges.some(([a, b]) => a <= from && to <= b));
}
