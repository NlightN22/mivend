import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';

import { ContractTypeSetting } from './entities/contract-type-setting.entity';

// The one SQL rule for "this contract counts in credit pools, terms and exposure"; true for a missing left-joined row.
export function creditContractSql(alias: string): string {
    return `NOT EXISTS (SELECT 1 FROM contract_type_setting cts WHERE cts.code = ${alias}."contractType" AND cts."nonCredit")`;
}

export async function nonCreditContractTypes(
    connection: TransactionalConnection,
    ctx: RequestContext,
): Promise<Set<string>> {
    const rows = await findBounded(connection.getRepository(ctx, ContractTypeSetting), {
        where: { nonCredit: true },
        order: { code: 'ASC' },
    });
    return new Set(rows.map(row => row.code));
}
