import { Logger } from '@vendure/core';

import { loggerCtx } from './types';

export interface StageTimer {
    time<T>(stage: string, run: () => Promise<T>): Promise<T>;
    report(operation: string): void;
}

export function formatStages(
    operation: string,
    totalMs: number,
    stages: ReadonlyMap<string, { calls: number; ms: number }>,
): string {
    const parts = [...stages].map(([name, s]) => `${name} ${s.calls}x ${Math.round(s.ms)} ms`);
    return `${operation} took ${Math.round(totalMs)} ms: ${parts.join(', ')}`;
}

export function createStageTimer(
    thresholdMs: number,
    now: () => number = performance.now.bind(performance),
): StageTimer {
    const startedAt = now();
    const stages = new Map<string, { calls: number; ms: number }>();
    return {
        async time(stage, run) {
            const from = now();
            try {
                return await run();
            } finally {
                const entry = stages.get(stage) ?? { calls: 0, ms: 0 };
                entry.calls += 1;
                entry.ms += now() - from;
                stages.set(stage, entry);
            }
        },
        report(operation) {
            const total = now() - startedAt;
            if (total >= thresholdMs)
                Logger.warn(formatStages(operation, total, stages), loggerCtx);
        },
    };
}

export function stageThresholdMs(): number {
    const value = Number(process.env.SEARCH_STAGE_LOG_MS);
    return Number.isFinite(value) && value > 0 ? value : 500;
}
