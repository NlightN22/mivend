import { RequestContext, TransactionalConnection } from '@vendure/core';
import { MAX_LADDER_STEPS } from '@mivend/plugin-rebate';
import { In } from 'typeorm';

import { DiscountGrant } from './discount-grant.entity';
import { DiscountRule } from './discount-rule.entity';
import { MAX_PRICE_TYPES, documentRuleErpId } from './ladder-rules';

// Every price type's rules of one grant document (root, steps, typed siblings) and their grants, row-locked in the open transaction.
export async function lockDocumentSet(
    connection: TransactionalConnection,
    txCtx: RequestContext,
    ruleId: string,
): Promise<{ rules: DiscountRule[]; grants: DiscountGrant[] }> {
    const repo = connection.getRepository(txCtx, DiscountRule);
    const rule = await repo.findOneOrFail({
        where: { id: Number(ruleId) },
        lock: { mode: 'pessimistic_write' },
    });
    const document = documentRuleErpId(rule.erpId);
    const escaped = document.replace(/[\\%_]/g, c => `\\${c}`);
    const others = await repo
        .createQueryBuilder('r')
        .setLock('pessimistic_write')
        .where('r.erpId = :document OR r.erpId LIKE :typed', { document, typed: `${escaped}:%` })
        .orWhere('r.parentRuleId = :root', { root: Number(ruleId) })
        .take(MAX_LADDER_STEPS * MAX_PRICE_TYPES)
        .getMany();
    const rules = [...new Map([rule, ...others].map(r => [r.id, r])).values()];
    const grants = await connection.getRepository(txCtx, DiscountGrant).find({
        where: { discountRuleId: In(others.map(r => String(r.id)).concat(ruleId)) },
        lock: { mode: 'pessimistic_write' },
        take: MAX_PRICE_TYPES,
    });
    return { rules, grants };
}

// Saved through the repositories so the change journal records each row.
export async function updateDocumentSet(
    connection: TransactionalConnection,
    txCtx: RequestContext,
    ruleId: string,
    change: { validTo: Date } | { frozenAt: Date | null },
): Promise<void> {
    const { rules, grants } = await lockDocumentSet(connection, txCtx, ruleId);
    const ruleRepo = connection.getRepository(txCtx, DiscountRule);
    for (const rule of rules) await ruleRepo.save(Object.assign(rule, change));
    const grantRepo = connection.getRepository(txCtx, DiscountGrant);
    for (const grant of grants) await grantRepo.save(Object.assign(grant, change));
}
