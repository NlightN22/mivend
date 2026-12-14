import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractCommitmentService } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import { PartnerCommitmentError } from './partner-commitment-errors';
import type { ScopeRef } from './partner-commitment.types';

const SUBCATEGORY_SQL = `WITH RECURSIVE up AS (
    SELECT c.id, c."parentId" FROM collection c JOIN collection_translation t ON t."baseId" = c.id
     WHERE t.slug = 'cat-' || $1
    UNION SELECT p.id, p."parentId" FROM collection p JOIN up ON up."parentId" = p.id)
SELECT 1 FROM up JOIN collection_translation t ON t."baseId" = up.id WHERE t.slug = 'cat-' || $2 LIMIT 1`;

// A part may be narrower than the level above: all products > one brand, or a category > its subcategories.
@Injectable()
export class PartnerCommitmentScopeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly commitments: ContractCommitmentService,
    ) {}

    async assertNarrower(ctx: RequestContext, parent: ScopeRef, child: ScopeRef): Promise<void> {
        await this.commitments.assertReferences(ctx, child);
        if (parent.scope === 'contract') return;
        if (parent.scope !== child.scope) throw new PartnerCommitmentError('wider');
        if (parent.scope === 'brand') {
            if (parent.brandManufacturerId !== child.brandManufacturerId)
                throw new PartnerCommitmentError('wider');
            return;
        }
        if (parent.productCategoryId === child.productCategoryId) return;
        const rows = await ctxQuery<unknown[]>(this.connection, ctx, SUBCATEGORY_SQL, [
            child.productCategoryId,
            parent.productCategoryId,
        ]);
        if (rows.length === 0) throw new PartnerCommitmentError('wider');
    }
}
