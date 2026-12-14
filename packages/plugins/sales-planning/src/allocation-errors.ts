import { GraphQLError } from 'graphql';

import { AllocationError } from './allocation-rules';
import type { ReconcileBreak } from './allocation-rules';

export const ALLOCATION_STALE = 'ALLOCATION_STALE';
export const HISTORY_UNAVAILABLE = 'HISTORY_UNAVAILABLE';
export const METRIC_NOT_ADDITIVE = 'METRIC_NOT_ADDITIVE';
export const RESERVE_NOT_ALLOWED = 'RESERVE_NOT_ALLOWED';
export const PLAN_UNRECONCILED = 'PLAN_UNRECONCILED';

export const allocationRefusal = (
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
): GraphQLError => new GraphQLError(message, { extensions: { code, ...extra } });

export const asRefusal = (error: unknown): unknown =>
    error instanceof AllocationError ? allocationRefusal(error.code, error.code) : error;

export const planUnreconciled = (breaks: readonly ReconcileBreak[]): GraphQLError =>
    allocationRefusal(
        PLAN_UNRECONCILED,
        'The decomposition is not reconciled: allocate the remainder or keep it as a reserve',
        { lines: breaks.slice(0, 20), total: breaks.length },
    );
