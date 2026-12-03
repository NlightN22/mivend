import { MAX_LINK_LENGTH } from './request-links';

export interface TurnoverLinks {
    turnoverClientUrl?: string;
    turnoverBrandUrl?: string;
    turnoverPositionUrl?: string;
}

export interface TurnoverNames {
    customer?: string;
    brands: Array<string | null | undefined>;
    products: string[];
}

const REPORT_PATH = '/analytics/orders';

// Repeated params with single URL encoding, as the manager report reads them; a link over the service limit is dropped.
function reportLink(
    base: string | undefined,
    params: Array<[string, string | undefined]>,
): string | undefined {
    if (!base || !URL.canParse(base)) return undefined;
    const url = new URL(REPORT_PATH, base);
    if (url.protocol !== 'https:' || params.some(([, v]) => !v?.trim())) return undefined;
    for (const [key, value] of params) url.searchParams.append(key, (value as string).trim());
    const link = url.toString();
    return link.length <= MAX_LINK_LENGTH ? link : undefined;
}

// The brand link needs one brand shared by every line and the position link a single line; otherwise the link is omitted.
export function buildTurnoverLinks(base: string | undefined, names: TurnoverNames): TurnoverLinks {
    const brands = new Set(names.brands.map(b => b?.trim() ?? ''));
    const brand = brands.size === 1 ? [...brands][0] : undefined;
    const product = names.products.length === 1 ? names.products[0] : undefined;
    const client = reportLink(base, [['customers', names.customer]]);
    const brandUrl = reportLink(base, [
        ['customers', names.customer],
        ['brands', brand],
    ]);
    const position = reportLink(base, [
        ['customers', names.customer],
        ['products', product],
    ]);
    return {
        ...(client && { turnoverClientUrl: client }),
        ...(brandUrl && { turnoverBrandUrl: brandUrl }),
        ...(position && { turnoverPositionUrl: position }),
    };
}
