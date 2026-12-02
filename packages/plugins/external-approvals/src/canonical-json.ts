import { createHash } from 'crypto';

export function canonicalJson(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
    if (value !== null && typeof value === 'object') {
        const entries = Object.entries(value as Record<string, unknown>)
            .filter(([, v]) => v !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
    }
    return JSON.stringify(value);
}

type Body = Record<string, unknown>;

// Fields added after requests were already sent (document number, customer link) never make a new version.
function stableSubset(body: unknown): unknown {
    if (typeof body !== 'object' || body === null) return body;
    const copy: Body = { ...(body as Body) };
    delete copy.documentNumber;
    if (typeof copy.counterparty === 'object' && copy.counterparty !== null) {
        const counterparty: Body = { ...(copy.counterparty as Body) };
        delete counterparty.url;
        copy.counterparty = counterparty;
    }
    return copy;
}

export function bodyHash(body: unknown): string {
    return createHash('sha256')
        .update(canonicalJson(stableSubset(body)))
        .digest('hex');
}
