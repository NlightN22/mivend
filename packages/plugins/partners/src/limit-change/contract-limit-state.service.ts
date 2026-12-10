import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import type { Counterparty } from '@mivend/plugin-counterparty';
import { Contract } from '@mivend/plugin-counterparty';
import { ctxQuery, findBounded } from 'shared';

import { parseLimitMinor } from './contract-limit-caps';
import type { ContractLimitState, PartnerCaps } from './contract-limit-caps';

interface PartnerRow {
    name: string;
    creditLimitAmount: string | null;
    creditTermDays: number | null;
    otherLimit: string;
}

const PARTNER_SQL = `SELECT p.name, p."creditLimitAmount", p."creditTermDays",
    COALESCE((SELECT SUM(c."creditLimit") FROM partner_counterparty o
        JOIN counterparty c ON c.id = o."counterpartyId"
        WHERE o."partnerId" = p.id AND o."validTo" IS NULL AND o."counterpartyId" <> $1), 0) AS "otherLimit"
    FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
    WHERE pc."counterpartyId" = $1 AND pc."validTo" IS NULL AND p.status = 'active' LIMIT 1`;

export interface LimitState {
    contracts: Contract[];
    states: ContractLimitState[];
    partner: PartnerCaps | null;
}

@Injectable()
export class ContractLimitStateService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(ctx: RequestContext, counterparty: Counterparty): Promise<LimitState> {
        const contracts = await findBounded(this.connection.getRepository(ctx, Contract), {
            where: { counterpartyId: String(counterparty.id) },
            order: { id: 'ASC' },
        });
        const states = contracts.map(c => ({
            id: Number(c.id),
            erpId: c.erpId,
            name: c.name ?? c.number,
            isActive: c.isActive,
            controlledIndividually: c.controlledIndividually === true,
            limitMinor: parseLimitMinor(c.creditLimit),
            debtDays: c.debtDaysLimit ?? 0,
            isMain: c.erpId !== null && c.erpId === counterparty.mainContractId,
        }));
        return { contracts, states, partner: await this.partnerOf(ctx, Number(counterparty.id)) };
    }

    private async partnerOf(
        ctx: RequestContext,
        counterpartyId: number,
    ): Promise<PartnerCaps | null> {
        const [row] = await ctxQuery<PartnerRow[]>(this.connection, ctx, PARTNER_SQL, [
            counterpartyId,
        ]);
        if (!row) return null;
        return {
            name: row.name,
            amountMinor:
                row.creditLimitAmount === null ? null : parseLimitMinor(row.creditLimitAmount),
            termDays: row.creditTermDays,
            otherCounterpartiesMinor: Math.round(Number(row.otherLimit) * 100),
        };
    }
}
