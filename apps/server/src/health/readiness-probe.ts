export interface DbProbe {
    query(sql: string): Promise<unknown>;
}

const TIMEOUT_MS = 2000;
const CACHE_MS = 3000;

export class ReadinessProbe {
    private cached: { at: number; ok: boolean } | undefined;
    private inflight: Promise<boolean> | undefined;

    constructor(
        private readonly db: DbProbe,
        private readonly timeoutMs = TIMEOUT_MS,
        private readonly cacheMs = CACHE_MS,
        private readonly now: () => number = Date.now,
    ) {}

    async isReady(): Promise<boolean> {
        if (this.cached && this.now() - this.cached.at < this.cacheMs) return this.cached.ok;
        this.inflight ??= this.probe().finally(() => {
            this.inflight = undefined;
        });
        return this.inflight;
    }

    private async probe(): Promise<boolean> {
        let timer: NodeJS.Timeout | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('database probe timed out')), this.timeoutMs);
        });
        let ok: boolean;
        try {
            await Promise.race([this.db.query('SELECT 1'), timeout]);
            ok = true;
        } catch {
            ok = false;
        } finally {
            clearTimeout(timer);
        }
        this.cached = { at: this.now(), ok };
        return ok;
    }
}
