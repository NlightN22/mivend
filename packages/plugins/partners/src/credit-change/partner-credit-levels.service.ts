import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    Contract,
    ContractEditService,
    Counterparty,
    limitContractSql,
    nonCreditContractTypes,
} from '@mivend/plugin-counterparty';
import { ctxQuery, findBounded } from 'shared';
import { In } from 'typeorm';

import { parseLimitMinor } from '../limit-change/contract-limit-caps';
import { PartnerCreditLineError } from './partner-credit-errors';
import type { LevelContract, UntouchedLevels } from './partner-credit-levels';

const UNTOUCHED_SQL = `SELECT COALESCE(SUM(CASE WHEN k."creditLimit" ~ '^[0-9]+(\\.[0-9]+)?$' AND k."controlledIndividually" IS NOT TRUE
        THEN k."creditLimit"::numeric END), 0) AS pools,
    MAX(CASE WHEN k."erpId" IS NOT NULL AND k."erpId" = c."mainContractId" THEN k."debtDaysLimit" END) AS "maxDays"
    FROM partner_counterparty o
    JOIN counterparty c ON c.id = o."counterpartyId"
    JOIN contract k ON k."counterpartyId" = o."counterpartyId"::text AND k."isActive" AND ${limitContractSql('k')}
    WHERE o."partnerId" = $1 AND o."validTo" IS NULL AND o."counterpartyId" <> ALL($2::int[])`;

const MEMBERS_SQL = `SELECT "counterpartyId" FROM partner_counterparty
    WHERE "partnerId" = $1 AND "validTo" IS NULL AND "counterpartyId" = ANY($2::int[]) LIMIT 200`;

export interface LoadedLevels {
    contracts: LevelContract[];
    rows: Map<number, Contract>;
    counterparties: Map<number, Counterparty>;
    untouched: UntouchedLevels;
}

// Reads the contracts of the named counterparties and the figures of the partner's other counterparties; call it under the partner lock.
@Injectable()
export class PartnerCreditLevelsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly edits: ContractEditService,
    ) {}

    // A contract outside the caller's scope answers like a missing one; one of another partner is refused by name.
    async counterpartiesOf(
        ctx: RequestContext,
        partnerId: number,
        contractIds: number[],
    ): Promise<number[]> {
        const found = await this.connection
            .getRepository(ctx, Contract)
            .find({ where: { id: In(contractIds) }, select: ['id', 'counterpartyId'] });
        if (found.length !== contractIds.length) {
            throw new PartnerCreditLineError(
                'CREDIT_LINE_CONTRACT_NOT_FOUND',
                'Contract not found',
            );
        }
        const ids = [...new Set(found.map(c => Number(c.counterpartyId)))].sort((a, b) => a - b);
        for (const id of ids) {
            try {
                await this.edits.writableCounterparty(ctx, id);
            } catch {
                // concurrency-reviewed: a refused scope check answers as a missing contract, nothing is written
                throw new PartnerCreditLineError(
                    'CREDIT_LINE_CONTRACT_NOT_FOUND',
                    'Contract not found',
                );
            }
        }
        const members = await ctxQuery<Array<{ counterpartyId: number }>>(
            this.connection,
            ctx,
            MEMBERS_SQL,
            [partnerId, ids],
        );
        if (members.length !== ids.length) {
            throw new PartnerCreditLineError(
                'CREDIT_LINE_OTHER_PARTNER',
                'A contract belongs to a counterparty of another partner',
            );
        }
        return ids;
    }

    async memberCount(
        ctx: RequestContext,
        partnerId: number,
        counterpartyIds: number[],
    ): Promise<number> {
        const members = await ctxQuery<unknown[]>(this.connection, ctx, MEMBERS_SQL, [
            partnerId,
            counterpartyIds,
        ]);
        return members.length;
    }

    async load(
        ctx: RequestContext,
        partnerId: number,
        counterpartyIds: number[],
    ): Promise<LoadedLevels> {
        const counterparties = new Map(
            (
                await findBounded(this.connection.getRepository(ctx, Counterparty), {
                    where: { id: In(counterpartyIds) },
                    order: { id: 'ASC' },
                })
            ).map(c => [Number(c.id), c]),
        );
        const rows = await findBounded(this.connection.getRepository(ctx, Contract), {
            where: { counterpartyId: In(counterpartyIds.map(String)) },
            order: { id: 'ASC' },
        });
        const nonCredit = await nonCreditContractTypes(this.connection, ctx);
        const contracts = rows.map(c => ({
            id: Number(c.id),
            counterpartyId: Number(c.counterpartyId),
            name: c.name ?? c.number,
            isActive: c.isActive,
            isMain:
                c.erpId !== null &&
                c.erpId === counterparties.get(Number(c.counterpartyId))?.mainContractId,
            nonCredit: nonCredit.has(c.contractType) || !!c.finishedOn,
            controlledIndividually: c.controlledIndividually === true,
            limitMinor: parseLimitMinor(c.creditLimit),
            debtDays: c.debtDaysLimit ?? 0,
        }));
        const [other] = await ctxQuery<Array<{ pools: string; maxDays: number | null }>>(
            this.connection,
            ctx,
            UNTOUCHED_SQL,
            [partnerId, counterpartyIds],
        );
        return {
            contracts,
            rows: new Map(rows.map(c => [Number(c.id), c])),
            counterparties,
            untouched: {
                poolsMinor: Math.round(Number(other?.pools ?? 0) * 100),
                maxDays: other?.maxDays ?? 0,
            },
        };
    }
}
