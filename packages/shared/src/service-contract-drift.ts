import { createHash } from 'node:crypto';

export type DriftStatus = 'ok' | 'drift' | 'unchecked';

export interface DriftResult {
    service: string;
    status: DriftStatus;
    pinned: string | null;
    observed: string | null;
    detail: string;
}

// An unreadable source is "unchecked", never "ok": silence must not look like a match.
export function compareContract(
    service: string,
    pinned: string | null,
    observed: string | null,
    detail = '',
): DriftResult {
    if (observed === null) return { service, status: 'unchecked', pinned, observed, detail };
    if (pinned === null) return { service, status: 'unchecked', pinned, observed, detail };
    return { service, status: pinned === observed ? 'ok' : 'drift', pinned, observed, detail };
}

function stable(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value as Record<string, unknown>)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([key, inner]) => [key, stable(inner)]),
        );
    }
    return value;
}

export function sha256Hex(text: string): string {
    return createHash('sha256').update(text).digest('hex');
}

function refsOf(value: unknown, into: Set<string>): void {
    if (Array.isArray(value)) value.forEach(item => refsOf(item, into));
    else if (value && typeof value === 'object') {
        for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
            if (key === '$ref' && typeof inner === 'string') into.add(inner);
            else refsOf(inner, into);
        }
    }
}

// Fingerprint of one path and every component schema it reaches, so an unrelated endpoint
// changing does not raise a false drift.
export function openApiPathFingerprint(
    doc: { paths?: Record<string, unknown>; components?: { schemas?: Record<string, unknown> } },
    path: string,
): string | null {
    const item = doc.paths?.[path];
    if (!item) return null;
    const schemas = doc.components?.schemas ?? {};
    const reached = new Map<string, unknown>();
    const queue = new Set<string>();
    refsOf(item, queue);
    for (const ref of queue) {
        const name = ref.replace('#/components/schemas/', '');
        if (reached.has(name) || !(name in schemas)) continue;
        reached.set(name, schemas[name]);
        refsOf(schemas[name], queue);
    }
    const reachedSorted = [...reached.entries()].sort(([a], [b]) => a.localeCompare(b));
    return sha256Hex(JSON.stringify(stable({ item, schemas: reachedSorted })));
}

// Highest vX.Y.Z tag; other tag shapes are ignored.
export function latestSemverTag(tags: string[]): string | null {
    const parsed = tags
        .map(tag => ({ tag, m: /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag) }))
        .filter((entry): entry is { tag: string; m: RegExpExecArray } => entry.m !== null)
        .map(({ tag, m }) => ({ tag, parts: [Number(m[1]), Number(m[2]), Number(m[3])] }));
    parsed.sort(
        (a, b) => b.parts[0] - a.parts[0] || b.parts[1] - a.parts[1] || b.parts[2] - a.parts[2],
    );
    return parsed[0]?.tag ?? null;
}
