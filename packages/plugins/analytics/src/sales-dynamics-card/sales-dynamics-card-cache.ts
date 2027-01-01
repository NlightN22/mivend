import { createHash } from 'node:crypto';

interface Entry<T> {
    at: number;
    value: Promise<T>;
}

// Identical reads share one call (single-flight) and a settled result is kept for a short time; the key is the scope itself, never the user.
export class ShortLivedCache<T> {
    private readonly entries = new Map<string, Entry<T>>();

    constructor(
        private readonly ttlMs: number,
        private readonly maxEntries: number,
        private readonly cacheable: (value: T) => boolean,
        private readonly now: () => number = Date.now,
    ) {}

    static keyOf(parts: unknown): string {
        return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
    }

    get(key: string, load: () => Promise<T>): Promise<T> {
        const hit = this.entries.get(key);
        if (hit && this.now() - hit.at < this.ttlMs) return hit.value;
        const value = load();
        this.entries.delete(key);
        this.entries.set(key, { at: this.now(), value });
        this.trim();
        void value.then(
            result => {
                if (!this.cacheable(result) && this.entries.get(key)?.value === value) {
                    this.entries.delete(key);
                }
            },
            () => {
                if (this.entries.get(key)?.value === value) this.entries.delete(key);
            },
        );
        return value;
    }

    private trim(): void {
        while (this.entries.size > this.maxEntries) {
            const oldest = this.entries.keys().next().value;
            if (oldest === undefined) return;
            this.entries.delete(oldest);
        }
    }
}
