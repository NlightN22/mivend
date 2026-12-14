import { Injectable } from '@nestjs/common';
import { Logger, UserInputError } from '@vendure/core';

import { loggerCtx } from '../types';
import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import { CustomerBaseClient } from './customer-base.client';
import { dayWindow, dayWindowOf } from './day-window';
import { MAX_UNIT_IDS, MAX_UNIT_PAGE, UNIT_STATES } from './customer-base.types';
import type {
    ActiveUnitCountRequest,
    ActiveUnitCountRow,
    UnitActivityRow,
    UnitSort,
    UnitState,
} from './customer-base.types';

export type UnitListOutcome = 'OK' | 'NOT_CONFIGURED' | 'TOO_LARGE' | 'UNAVAILABLE';

export interface UnitListInput {
    // ERP ids, already cut to what the viewer may see; an empty list answers nothing, never everything.
    counterpartyErpIds: string[];
    states: UnitState[];
    sort: UnitSort;
    skip: number;
    take: number;
    timeZone: string;
    now?: Date;
}

export interface UnitWindowInput {
    counterpartyErpIds: string[];
    days: number;
    endsDaysAgo: number;
    timeZone: string;
    now?: Date;
}

export interface UnitListResult {
    outcome: UnitListOutcome;
    rows: UnitActivityRow[];
    totalItems: number;
    stateCounts: Record<UnitState, number>;
}

export interface ActiveUnitCountResult {
    outcome: UnitListOutcome;
    rows: ActiveUnitCountRow[];
}

const none = (outcome: UnitListOutcome): UnitListResult => ({
    outcome,
    rows: [],
    totalItems: 0,
    stateCounts: { ACTIVE: 0, FADING: 0, LOST: 0, NEW: 0 },
});

const OUTCOME_BY_KIND: Record<string, UnitListOutcome> = {
    NOT_CONFIGURED: 'NOT_CONFIGURED',
    TOO_LARGE: 'TOO_LARGE',
};

// One page of the unit activity list; the service sorts, filters by state and pages, nothing is computed here.
@Injectable()
export class CustomerBaseAnalyticsService {
    constructor(private readonly client: CustomerBaseClient) {}

    async listUnits(input: UnitListInput): Promise<UnitListResult> {
        if (input.counterpartyErpIds.length === 0) return none('OK');
        if (input.counterpartyErpIds.length > MAX_UNIT_IDS) return none('TOO_LARGE');
        const window = dayWindow(input.now ?? new Date(), input.timeZone);
        const wanted = input.skip + input.take;
        const rows: UnitActivityRow[] = [];
        try {
            let token = '';
            let counts = none('OK').stateCounts;
            do {
                const page = await this.client.listUnitActivity({
                    counterpartyIds: input.counterpartyErpIds,
                    ...window,
                    timeZone: input.timeZone,
                    sort: input.sort,
                    states: input.states,
                    pageSize: MAX_UNIT_PAGE,
                    pageToken: token,
                });
                counts = page.stateCounts;
                rows.push(...page.rows);
                token = page.nextPageToken;
            } while (token && rows.length < wanted && rows.length > 0);
            const shown: readonly UnitState[] = input.states.length ? input.states : UNIT_STATES;
            return {
                outcome: 'OK',
                rows: rows.slice(input.skip, wanted),
                totalItems: shown.reduce((sum, state) => sum + counts[state], 0),
                stateCounts: counts,
            };
        } catch (error) {
            return this.failure(error);
        }
    }

    // Every counterparty with a shipment in the history, with its net amount in the window of `days` days ending
    // `endsDaysAgo` days ago; one row per counterparty, never a part: a failure answers no rows.
    async listAllUnits(input: UnitWindowInput): Promise<UnitListResult> {
        if (input.counterpartyErpIds.length === 0) return none('OK');
        if (input.counterpartyErpIds.length > MAX_UNIT_IDS) return none('TOO_LARGE');
        const window = dayWindowOf(
            input.now ?? new Date(),
            input.timeZone,
            input.days,
            input.endsDaysAgo,
        );
        const rows: UnitActivityRow[] = [];
        try {
            let token = '';
            let counts = none('OK').stateCounts;
            do {
                const page = await this.client.listUnitActivity({
                    counterpartyIds: input.counterpartyErpIds,
                    ...window,
                    timeZone: input.timeZone,
                    sort: 'LAST_SHIPMENT_DESC',
                    states: [],
                    pageSize: MAX_UNIT_PAGE,
                    pageToken: token,
                });
                counts = page.stateCounts;
                rows.push(...page.rows);
                token = page.nextPageToken;
            } while (token);
            return { outcome: 'OK', rows, totalItems: rows.length, stateCounts: counts };
        } catch (error) {
            return this.failure(error);
        }
    }

    // Distinct units per set and month; the ids of all sets share the 50,000 of one call, more is TOO_LARGE.
    async countActiveUnits(request: ActiveUnitCountRequest): Promise<ActiveUnitCountResult> {
        const ids = request.sets.reduce((total, set) => total + set.unitIds.length, 0);
        if (ids > MAX_UNIT_IDS) return { outcome: 'TOO_LARGE', rows: [] };
        try {
            return { outcome: 'OK', rows: await this.client.getActiveUnitCount(request) };
        } catch (error) {
            return { outcome: this.failure(error).outcome, rows: [] };
        }
    }

    private failure(error: unknown): UnitListResult {
        if (!(error instanceof OrderMetricsError)) throw error;
        if (error.kind === 'INVALID_ARGUMENT') throw new UserInputError(error.message);
        const outcome = OUTCOME_BY_KIND[error.kind] ?? 'UNAVAILABLE';
        if (outcome === 'UNAVAILABLE')
            Logger.warn(`Customer base analytics: ${error.message}`, loggerCtx);
        return none(outcome);
    }
}
