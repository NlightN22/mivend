import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

export interface PlanPeriodReader {
    // The latest end of the approved plans of these territories whose period covers the day; null with none.
    latestApprovedEnd: (
        ctx: RequestContext,
        territoryIds: readonly number[],
        day: string,
    ) => Promise<string | null>;
}

// The sales-planning plugin registers the reader; this plugin never imports it.
@Injectable()
export class PlanPeriodPort {
    private reader: PlanPeriodReader | null = null;

    register(reader: PlanPeriodReader): void {
        this.reader = reader;
    }

    latestApprovedEnd(
        ctx: RequestContext,
        territoryIds: readonly number[],
        day: string,
    ): Promise<string | null> {
        // Without the reader an approved period could be changed, so nothing is dated.
        if (!this.reader) throw new Error('The plan period reader is not connected');
        return this.reader.latestApprovedEnd(ctx, territoryIds, day);
    }
}
