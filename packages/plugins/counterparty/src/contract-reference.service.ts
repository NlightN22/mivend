import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ctxQuery } from 'shared';

export interface ContractReferences {
    organizationId?: string | null;
    priceTypeId?: string | null;
    currency?: string | null;
}

// The same id spaces the contract stream resolves: organization and price type by ERP id, currency by code.
const CHECKS = [
    ['organizationId', 'organization', `SELECT 1 FROM organization_requisites WHERE "erpId" = $1`],
    ['priceTypeId', 'price type', `SELECT 1 FROM price_type WHERE "externalId" = $1`],
    ['currency', 'currency', `SELECT 1 FROM currency_record WHERE code = $1`],
] as const;

@Injectable()
export class ContractReferenceService {
    constructor(private readonly connection: TransactionalConnection) {}

    async assertKnown(ctx: RequestContext, refs: ContractReferences): Promise<void> {
        for (const [key, label, sql] of CHECKS) {
            const value = refs[key];
            if (value == null) continue;
            const rows = await ctxQuery<unknown[]>(this.connection, ctx, `${sql} LIMIT 1`, [value]);
            if (rows.length === 0) throw new UserInputError(`Unknown ${label}: ${value}`);
        }
    }
}
