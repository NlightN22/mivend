import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { getManyBounded } from 'shared';

const CHUNK = 1_000;

// A customer line goes only on a customer the caller sees, so nobody reads a name outside the own counterparty scope.
@Injectable()
export class SalesPlanCustomerGuardService {
    constructor(private readonly counterparties: CounterpartyService) {}

    async assertVisible(ctx: RequestContext, erpIds: readonly string[]): Promise<void> {
        const wanted = [...new Set(erpIds)];
        for (let i = 0; i < wanted.length; i += CHUNK) {
            const part = wanted.slice(i, i + CHUNK);
            const qb = (await this.counterparties.visibleFilteredQb(ctx, {})).andWhere(
                'c.erpId IN (:...wanted)',
                { wanted: part },
            );
            if ((await getManyBounded(qb, part.length)).length !== part.length) {
                throw new ForbiddenError();
            }
        }
    }
}
