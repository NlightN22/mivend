import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';

import { ContractTypeSetting } from './entities/contract-type-setting.entity';

// The one SQL rule for "this contract counts in credit pools, terms and exposure"; true for a missing left-joined row.
export function creditContractSql(alias: string): string {
    return `NOT EXISTS (SELECT 1 FROM contract_type_setting cts WHERE cts.code = ${alias}."contractType" AND cts."nonCredit")`;
}

// Counts in the limit pool and deferral days: a credit type and not finished. Exposure keeps the type rule alone.
export function limitContractSql(alias: string): string {
    return `(${alias}."finishedOn" IS NULL AND ${creditContractSql(alias)})`;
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

// A type with a row that forbids auto-renewal; a type without a row renews as before.
export function autoRenewalAllowedSql(alias: string): string {
    return `NOT EXISTS (SELECT 1 FROM contract_type_setting cts WHERE cts.code = ${alias}."contractType" AND NOT cts."autoRenewalAllowed")`;
}

export async function noAutoRenewalContractTypes(
    connection: TransactionalConnection,
    ctx: RequestContext,
): Promise<Set<string>> {
    const rows = await findBounded(connection.getRepository(ctx, ContractTypeSetting), {
        where: { autoRenewalAllowed: false },
        order: { code: 'ASC' },
    });
    return new Set(rows.map(row => row.code));
}
