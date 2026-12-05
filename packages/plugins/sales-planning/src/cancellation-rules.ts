import { RequestContext, TransactionalConnection } from '@vendure/core';
import { GraphQLError } from 'graphql';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import type { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanCancellation } from './entities/sales-plan-cancellation.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { OPEN_VERSION_STATUSES } from './types';

// A cancellation and an open revision never live together; both sides check under the plan lock.
export const PLAN_CANCEL_OPEN_REVISION = 'PLAN_CANCEL_OPEN_REVISION';
export const PLAN_REVISE_CANCELLATION_PENDING = 'PLAN_REVISE_CANCELLATION_PENDING';

const refusal = (code: string, message: string): GraphQLError =>
    new GraphQLError(message, { extensions: { code } });

export const cancelOpenRevision = (): GraphQLError =>
    refusal(
        PLAN_CANCEL_OPEN_REVISION,
        'The plan has an open version: withdraw the draft or wait for its decision first',
    );

export const reviseCancellationPending = (): GraphQLError =>
    refusal(
        PLAN_REVISE_CANCELLATION_PENDING,
        'A cancellation of the plan waits for approval: wait for the decision first',
    );

export function hasOpenVersion(
    connection: TransactionalConnection,
    ctx: RequestContext,
    planId: number,
): Promise<boolean> {
    return connection
        .getRepository(ctx, SalesPlanVersion)
        .existsBy({ planId, status: In([...OPEN_VERSION_STATUSES]) });
}

// The ids of the plans whose effective version has a cancellation waiting.
export async function plansAwaitingCancellation(
    connection: TransactionalConnection,
    ctx: RequestContext,
    plans: readonly SalesPlan[],
): Promise<Set<number>> {
    const versionIds = plans.flatMap(plan => plan.effectiveVersionId ?? []);
    if (versionIds.length === 0) return new Set();
    const rows = await findBounded(
        connection.getRepository(ctx, SalesPlanCancellation),
        { where: { versionId: In(versionIds), status: 'pending' } },
        versionIds.length,
    );
    return new Set(rows.map(row => row.planId));
}
