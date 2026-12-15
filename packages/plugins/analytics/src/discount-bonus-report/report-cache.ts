import { createHash } from 'node:crypto';

export const REPORT_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 200;

// Raw Analytics answers are cached by the exact request that was sent, so the key already carries the viewer's cut customer list.
export class ReportCache<T> {
    private readonly entries = new Map<string, { at: number; value: T }>();

    constructor(
        private readonly ttlMs: number = REPORT_CACHE_TTL_MS,
        private readonly now: () => number = Date.now,
    ) {}

    static key(parts: unknown): string {
        return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
    }

    async through(key: string, load: () => Promise<T>): Promise<T> {
        const hit = this.entries.get(key);
        if (hit && this.now() - hit.at < this.ttlMs) return hit.value;
        const value = await load();
        if (this.entries.size >= MAX_ENTRIES) {
            const oldest = this.entries.keys().next().value;
            if (oldest !== undefined) this.entries.delete(oldest);
        }
        this.entries.set(key, { at: this.now(), value });
        return value;
    }
}
