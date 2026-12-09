import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQueryBounded } from 'shared';

import { Partner } from './entities/partner.entity';
import { PartnerRefusalError } from './partner-errors';
import { cleanInput } from './partner-rules';
import { PartnerScopeService } from './partner-scope.service';
import type { PartnerInput } from './types';

@Injectable()
export class PartnerWriteService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly scopes: PartnerScopeService,
    ) {}

    async create(ctx: RequestContext, input: PartnerInput): Promise<Partner> {
        const creatorId = await this.scopes.currentAdministratorId(ctx);
        const values = cleanInput({
            ...input,
            responsibleAdministratorId: input.responsibleAdministratorId ?? creatorId,
        });
        await this.scopes.assertCanOwn(ctx, values.responsibleAdministratorId);
        await this.assertPriceType(ctx, values.defaultPriceType);
        const number = await this.numbering.next(ctx, 'partner');
        return this.connection.getRepository(ctx, Partner).save(new Partner({ ...values, number }));
    }

    async update(ctx: RequestContext, id: number, input: PartnerInput): Promise<Partner> {
        return this.connection.withTransaction(ctx, async tx => {
            const repo = this.connection.getRepository(tx, Partner);
            const partner = await repo
                .createQueryBuilder('p')
                .setLock('pessimistic_write')
                .where('p.id = :id', { id })
                .getOne();
            if (!partner) throw new EntityNotFoundError('Partner', id);
            await this.scopes.assertCanWrite(tx, partner);
            const values = cleanInput(input);
            if (values.responsibleAdministratorId !== partner.responsibleAdministratorId) {
                await this.scopes.assertCanOwn(tx, values.responsibleAdministratorId);
            }
            await this.assertPriceType(tx, values.defaultPriceType);
            await repo.update(id, values);
            return repo.findOneByOrFail({ id });
        });
    }

    private async assertPriceType(ctx: RequestContext, code: string | null): Promise<void> {
        if (code === null) return;
        const rows = await ctxQueryBounded(
            this.connection,
            ctx,
            'SELECT 1 FROM "price_type" WHERE "code" = $1 AND "isActive" = true',
            [code],
        );
        if (rows.length === 0) throw new PartnerRefusalError('unknownPriceType');
    }
}
