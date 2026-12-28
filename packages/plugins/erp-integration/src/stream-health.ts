export type StreamDrift = 'NOT_CONSUMED' | 'NOT_IN_CONTRACT' | 'UNKNOWN_STREAM' | null;

export interface StreamHealthLag {
    topic: string;
    totalLag: string | null;
    polledAt: Date;
    partitions: {
        partition: number;
        committedOffset: string | null;
        endOffset: string;
        lag: string | null;
    }[];
}

export interface StreamHealthBacklog {
    pending: number;
    processing: number;
    failed: number;
    dependencyMissing: number;
    replayPending: number;
    oldestPendingAt: Date | null;
}

export interface StreamHealthNoop {
    count: number;
    lastReason: string | null;
}

export const inboxNeedsAttention = (
    backlog: StreamHealthBacklog | undefined,
    now: Date,
    pendingOlderThanMinutes: number,
): boolean =>
    Boolean(backlog) &&
    (backlog!.failed > 0 ||
        (backlog!.oldestPendingAt !== null &&
            now.getTime() - backlog!.oldestPendingAt.getTime() > pendingOlderThanMinutes * 60_000));

export interface StreamHealthInput {
    contractStreams: readonly string[];
    consumedStreams: readonly string[];
    ignoredStreams: Readonly<Record<string, string>>;
    topics: Readonly<Record<string, string>>;
    lagByStream: ReadonlyMap<string, StreamHealthLag>;
    backlogByStream: ReadonlyMap<string, StreamHealthBacklog>;
    noopByStream: ReadonlyMap<string, StreamHealthNoop>;
    contactFailureByStream?: ReadonlyMap<string, StreamHealthNoop>;
    inboxPendingOlderThanMinutes: number;
    now?: Date;
}

export interface StreamHealthRow {
    stream: string;
    topic: string | null;
    inContract: boolean;
    consumed: boolean;
    ignoredReason: string | null;
    drift: StreamDrift;
    lag: StreamHealthLag | null;
    pending: number;
    processing: number;
    failed: number;
    dependencyMissing: number;
    replayPending: number;
    oldestPendingAt: Date | null;
    noop24h: number;
    lastNoopReason: string | null;
    contactFailures24h: number;
    lastContactFailure: string | null;
    // A failed row, or a pending row older than the inbox rule (#525).
    attention: boolean;
}

// Streams that share a topic (the order streams) all show that topic's lag.
export function lagByConsumedStream(
    lags: readonly (StreamHealthLag & { stream: string })[],
    topics: Readonly<Record<string, string>>,
): Map<string, StreamHealthLag> {
    const byTopic = new Map(lags.map(lag => [lag.topic, lag]));
    const result = new Map<string, StreamHealthLag>();
    for (const [stream, topic] of Object.entries(topics)) {
        const lag = byTopic.get(topic);
        if (lag) result.set(stream, lag);
    }
    return result;
}

function driftOf(
    inContract: boolean,
    consumed: boolean,
    ignored: boolean,
    hasSignals: boolean,
): StreamDrift {
    if (inContract && !consumed) return ignored ? null : 'NOT_CONSUMED';
    if (!inContract && consumed) return 'NOT_IN_CONTRACT';
    if (!inContract && !consumed && hasSignals) return 'UNKNOWN_STREAM';
    return null;
}

export function buildStreamHealthRows(input: StreamHealthInput): StreamHealthRow[] {
    const all = new Set<string>([
        ...input.contractStreams,
        ...input.consumedStreams,
        ...input.lagByStream.keys(),
        ...input.backlogByStream.keys(),
    ]);
    const contract = new Set(input.contractStreams);
    const consumed = new Set(input.consumedStreams);

    return [...all].sort().map(stream => {
        const backlog = input.backlogByStream.get(stream);
        const lag = input.lagByStream.get(stream) ?? null;
        const ignoredReason = input.ignoredStreams[stream] ?? null;
        return {
            stream,
            topic: input.topics[stream] ?? lag?.topic ?? null,
            inContract: contract.has(stream),
            consumed: consumed.has(stream),
            ignoredReason,
            drift: driftOf(
                contract.has(stream),
                consumed.has(stream),
                ignoredReason !== null,
                backlog !== undefined || lag !== null,
            ),
            lag,
            pending: backlog?.pending ?? 0,
            processing: backlog?.processing ?? 0,
            failed: backlog?.failed ?? 0,
            dependencyMissing: backlog?.dependencyMissing ?? 0,
            replayPending: backlog?.replayPending ?? 0,
            oldestPendingAt: backlog?.oldestPendingAt ?? null,
            noop24h: input.noopByStream.get(stream)?.count ?? 0,
            lastNoopReason: input.noopByStream.get(stream)?.lastReason ?? null,
            contactFailures24h: input.contactFailureByStream?.get(stream)?.count ?? 0,
            lastContactFailure: input.contactFailureByStream?.get(stream)?.lastReason ?? null,
            attention: inboxNeedsAttention(
                backlog,
                input.now ?? new Date(),
                input.inboxPendingOlderThanMinutes,
            ),
        };
    });
}
