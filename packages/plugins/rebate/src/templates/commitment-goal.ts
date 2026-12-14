import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { TermIssue } from './document-terms';
import type { FieldRule } from './mechanism-template.types';

interface Commitment {
    kind: string;
    target: string;
    currency: string | null;
}

// A linked commitment is the goal of the agreement, so its target obeys the goal range; a range it cannot be compared with refuses it.
export async function commitmentGoalIssues(
    connection: TransactionalConnection,
    ctx: RequestContext,
    draft: { goalCommitmentUuid: string | null; currency: string },
    rules: FieldRule[],
): Promise<TermIssue[]> {
    const rule = rules.find(r => r.field === 'goalAmount');
    if (!draft.goalCommitmentUuid || !rule || (rule.min === null && rule.max === null)) return [];
    const [commitment] = await ctxQuery<Commitment[]>(
        connection,
        ctx,
        `SELECT cc.kind, cc.target::text AS target, k.currency FROM contract_commitment cc
           JOIN contract k ON k.id = cc."contractId" WHERE cc.uuid::text = $1`,
        [draft.goalCommitmentUuid],
    );
    if (commitment?.kind !== 'amount' || commitment.currency !== draft.currency) {
        return ['TERM_COMMITMENT_UNCOMPARABLE'];
    }
    const minor = Math.round(Number(commitment.target) * 100);
    if (rule.min !== null && minor < rule.min) return ['TERM_COMMITMENT_BELOW_MIN'];
    return rule.max !== null && minor > rule.max ? ['TERM_COMMITMENT_ABOVE_MAX'] : [];
}
