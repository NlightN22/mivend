import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { PriceTypeAccessService } from '@mivend/plugin-access-control';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

export interface SpecialTermsPriceType {
    code: string;
    name: string;
}

// The price type of each counterparty's main contract, read for the counterparties the caller sees.
const CONTRACT_PRICE_TYPE_SQL = `SELECT c.id::text AS "counterpartyId", pt.code, pt.name
    FROM counterparty c
    JOIN contract co ON co."erpId" = c."mainContractId" AND co."isActive" = true
    JOIN price_type pt ON pt."externalId" = co."priceTypeId" AND pt."isActive" = true
    WHERE c.id::text = ANY($1::text[])`;

// A filer who cannot pick a price type files with the one the customers' own contracts carry.
@Injectable()
export class SpecialTermsPriceTypeService {
    constructor(
        private connection: TransactionalConnection,
        private counterparties: CounterpartyService,
        private priceTypeAccess: PriceTypeAccessService,
    ) {}

    async forCounterparty(ctx: RequestContext, id: string): Promise<SpecialTermsPriceType | null> {
        const [only] = await this.contractTypes(ctx, [id]);
        return only ? { code: only.code, name: only.name } : null;
    }

    async assertAllowed(
        ctx: RequestContext,
        code: string,
        counterpartyIds: readonly string[],
    ): Promise<void> {
        if (await this.priceTypeAccess.isCodeAllowed(ctx, code)) return;
        const ids = [...new Set(counterpartyIds.map(String))];
        const found = ids.length ? await this.contractTypes(ctx, ids) : [];
        if (
            ids.length === 0 ||
            found.length !== ids.length ||
            found.some(row => row.code !== code)
        ) {
            throw new ForbiddenError();
        }
    }

    private async contractTypes(
        ctx: RequestContext,
        ids: string[],
    ): Promise<Array<{ counterpartyId: string; code: string; name: string }>> {
        const seen = await this.counterparties.visibleIdsAmong(ctx, ids);
        if (seen.length === 0) return [];
        return ctxQuery(this.connection, ctx, CONTRACT_PRICE_TYPE_SQL, [seen]);
    }
}
