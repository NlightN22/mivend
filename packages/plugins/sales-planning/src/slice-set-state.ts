import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { SalesSliceSet } from './entities/sales-slice-set.entity';

// Any content edit of a set returns it to draft; call inside the set lock.
export async function markSetEdited(
    connection: TransactionalConnection,
    ctx: RequestContext,
    setId: number,
): Promise<void> {
    await ctxQuery(
        connection,
        ctx,
        `UPDATE sales_slice_set SET status = 'draft', "contentVersion" = "contentVersion" + 1,
                "updatedAt" = now() WHERE id = $1`,
        [setId],
    );
}

export function assertSetsApproved(sets: readonly SalesSliceSet[]): void {
    const draft = sets.filter(set => set.status !== 'approved').map(set => set.code);
    if (draft.length > 0) {
        throw new UserInputError(
            `Slice sets awaiting approval cannot be used: ${draft.join(', ')}`,
        );
    }
}
