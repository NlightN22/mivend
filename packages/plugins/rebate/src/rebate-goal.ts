import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export type GoalIssue =
    | 'GOAL_AMBIGUOUS'
    | 'GOAL_COMMITMENT_NOT_FOUND'
    | 'GOAL_COMMITMENT_NOT_EFFECTIVE'
    | 'GOAL_COMMITMENT_UNCOMPARABLE'
    | 'GOAL_COMMITMENT_PERIOD';

export interface GoalWish {
    partnerUuid: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
}

export interface GoalSnapshot {
    snapshot: number | null;
    issues: GoalIssue[];
}

interface CommitmentRow {
    kind: string;
    currency: string | null;
    target: string;
    status: string;
    validFrom: string;
    validTo: string;
}

// The effective goal of an agreement: the typed figure, or the target copied from its partner commitment.
export const agreementGoalSql = (alias: string): string =>
    `COALESCE(${alias}."goalAmount", ${alias}."goalSnapshotAmount")`;

// A goal is the link to a partner commitment or a typed figure, never both.
export const goalIsAmbiguous = (link: string | null | undefined, typed: number | null): boolean =>
    !!link && typed !== null;

// Reads the target of the partner's own commitment in effect, for the same unit and period; it is copied, so a later change of the commitment moves nothing.
export async function snapshotGoalCommitment(
    connection: TransactionalConnection,
    ctx: RequestContext,
    link: string | null | undefined,
    wish: GoalWish,
): Promise<GoalSnapshot> {
    if (!link) return { snapshot: null, issues: [] };
    const [row] = await ctxQuery<CommitmentRow[]>(
        connection,
        ctx,
        `SELECT c.kind, c.currency, c.target::text AS target, c.status, c."validFrom"::text AS "validFrom", c."validTo"::text AS "validTo"
           FROM partner_commitment c JOIN partner p ON p.id = c."partnerId"
          WHERE c.uuid = $1 AND p.uuid = $2 FOR SHARE OF c`,
        [link, wish.partnerUuid],
    );
    if (!row) return { snapshot: null, issues: ['GOAL_COMMITMENT_NOT_FOUND'] };
    if (row.status !== 'effective') {
        return { snapshot: null, issues: ['GOAL_COMMITMENT_NOT_EFFECTIVE'] };
    }
    if (row.kind !== 'amount' || row.currency !== wish.currency) {
        return { snapshot: null, issues: ['GOAL_COMMITMENT_UNCOMPARABLE'] };
    }
    if (row.validFrom !== wish.periodFrom || row.validTo !== wish.periodTo) {
        return { snapshot: null, issues: ['GOAL_COMMITMENT_PERIOD'] };
    }
    const snapshot = Math.round(Number(row.target) * 100);
    return snapshot > 0
        ? { snapshot, issues: [] }
        : { snapshot: null, issues: ['GOAL_COMMITMENT_UNCOMPARABLE'] };
}
