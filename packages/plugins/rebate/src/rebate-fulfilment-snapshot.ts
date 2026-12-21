import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { FULFILMENT_METRIC, type CommitmentTerms } from './rebate-fulfilment';
import { snapshotGoalCommitment, type GoalIssue, type GoalWish } from './rebate-goal';

export interface ResolvedGoal {
    snapshot: number | null;
    terms: CommitmentTerms | null;
    issues: GoalIssue[];
}

interface CommitmentRow {
    number: string;
    kind: string;
    currency: string | null;
    target: string;
    scope: CommitmentTerms['scope'];
    manufacturerId: string | null;
    categoryId: string | null;
    status: string;
    validFrom: string;
    validTo: string;
}

// The commitment is the whole evaluation window, so its period must be the period of the agreement.
async function snapshotTerms(
    connection: TransactionalConnection,
    ctx: RequestContext,
    link: string,
    wish: GoalWish,
): Promise<ResolvedGoal> {
    const refused = (issue: GoalIssue): ResolvedGoal => ({
        snapshot: null,
        terms: null,
        issues: [issue],
    });
    const [row] = await ctxQuery<CommitmentRow[]>(
        connection,
        ctx,
        `SELECT c.number, c.kind, c.currency, c.target::text AS target, c.scope, c."brandManufacturerId" AS "manufacturerId",
                c."productCategoryId" AS "categoryId", c.status, c."validFrom"::text AS "validFrom", c."validTo"::text AS "validTo"
           FROM partner_commitment c JOIN partner p ON p.id = c."partnerId"
          WHERE c.uuid = $1 AND p.uuid = $2 FOR SHARE OF c`,
        [link, wish.partnerUuid],
    );
    if (!row) return refused('GOAL_COMMITMENT_NOT_FOUND');
    if (row.status !== 'effective') return refused('GOAL_COMMITMENT_NOT_EFFECTIVE');
    const money = row.kind === 'amount' && row.currency === wish.currency;
    if (!money && row.kind !== 'weight') return refused('GOAL_COMMITMENT_UNCOMPARABLE');
    const unnamed =
        (row.scope === 'brand' && !row.manufacturerId) ||
        (row.scope === 'category' && !row.categoryId);
    const target = money ? Math.round(Number(row.target) * 100) : Number(row.target);
    if (unnamed || !(target > 0)) return refused('GOAL_COMMITMENT_UNCOMPARABLE');
    if (row.validFrom !== wish.periodFrom || row.validTo !== wish.periodTo) {
        return refused('GOAL_COMMITMENT_PERIOD');
    }
    return {
        snapshot: null,
        issues: [],
        terms: {
            number: row.number,
            kind: money ? 'amount' : 'weight',
            target,
            scope: row.scope,
            manufacturerId: row.manufacturerId,
            categoryId: row.categoryId,
        },
    };
}

// What the linked commitment gives the document: a money goal figure, or the terms a fulfilment rebate is judged by.
export async function resolveGoal(
    connection: TransactionalConnection,
    ctx: RequestContext,
    draft: GoalWish & {
        metric: string;
        goalAmount: number | null;
        goalPartnerCommitmentUuid: string | null;
    },
): Promise<ResolvedGoal> {
    const link = draft.goalPartnerCommitmentUuid;
    if (draft.metric === FULFILMENT_METRIC) {
        return link
            ? snapshotTerms(connection, ctx, link, draft)
            : { snapshot: null, terms: null, issues: [] };
    }
    if (link && draft.goalAmount !== null) return { snapshot: null, terms: null, issues: [] };
    return { ...(await snapshotGoalCommitment(connection, ctx, link, draft)), terms: null };
}
