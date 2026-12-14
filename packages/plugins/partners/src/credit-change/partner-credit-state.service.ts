import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { creditContractSql } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import { Partner } from '../entities/partner.entity';
import { parseLimitMinor } from '../limit-change/contract-limit-caps';
import type { PartnerCreditState } from './partner-credit-caps';

interface FiguresRow {
    pools: string;
    maxDays: number | null;
}

const FIGURES_SQL = `SELECT COALESCE(SUM(CASE WHEN k."creditLimit" ~ '^[0-9]+(\\.[0-9]+)?$' AND k."controlledIndividually" IS NOT TRUE
        THEN k."creditLimit"::numeric END), 0) AS pools,
    MAX(CASE WHEN k."erpId" IS NOT NULL AND k."erpId" = c."mainContractId" THEN k."debtDaysLimit" END) AS "maxDays"
    FROM partner_counterparty o
    JOIN counterparty c ON c.id = o."counterpartyId"
    JOIN contract k ON k."counterpartyId" = o."counterpartyId"::text AND k."isActive" AND ${creditContractSql('k')}
    WHERE o."partnerId" = $1 AND o."validTo" IS NULL`;

export interface LoadedPartnerCredit {
    partner: Partner;
    state: PartnerCreditState;
}

// Pools and the largest main-contract term are read from the contracts now, never from a stored pool.
@Injectable()
export class PartnerCreditStateService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(
        ctx: RequestContext,
        partnerId: number,
        forUpdate = false,
    ): Promise<LoadedPartnerCredit> {
        const qb = this.connection
            .getRepository(ctx, Partner)
            .createQueryBuilder('p')
            .where('p.id = :partnerId', { partnerId });
        if (forUpdate) qb.setLock('pessimistic_write');
        const partner = await qb.getOne();
        if (!partner) throw new EntityNotFoundError('Partner', partnerId);
        const [figures] = await ctxQuery<FiguresRow[]>(this.connection, ctx, FIGURES_SQL, [
            partnerId,
        ]);
        return {
            partner,
            state: {
                partnerId,
                amountMinor:
                    partner.creditLimitAmount === null
                        ? null
                        : parseLimitMinor(partner.creditLimitAmount),
                termDays: partner.creditTermDays,
                poolsMinor: Math.round(Number(figures?.pools ?? 0) * 100),
                maxCounterpartyDays: figures?.maxDays ?? 0,
            },
        };
    }
}
