import { expect } from 'vitest';

// The kinds Work counts for a request: links[], documentUrl as a document, counterparty.url as a counterparty.
export function expectLinkKinds(body: unknown, required: string[]): void {
    const b = body as {
        links?: Array<{ kind: string; url: string }>;
        documentUrl?: string;
        counterparty?: { url?: string };
    };
    const pairs = [
        ...(b.links ?? []).map(l => ({ kind: l.kind, url: l.url })),
        ...(b.documentUrl ? [{ kind: 'document', url: b.documentUrl }] : []),
        ...(b.counterparty?.url ? [{ kind: 'counterparty', url: b.counterparty.url }] : []),
    ];
    expect(new Set(pairs.map(p => p.kind))).toEqual(new Set(required));
    expect(new Set(pairs.map(p => `${p.kind} ${p.url}`)).size).toBe(pairs.length);
    expect(pairs.every(p => p.url.startsWith('https://') && p.url.length <= 1000)).toBe(true);
    expect(pairs.length).toBeLessThanOrEqual(20);
}
