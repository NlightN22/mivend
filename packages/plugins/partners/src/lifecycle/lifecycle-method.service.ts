import { Injectable } from '@nestjs/common';
import { InternalServerError, RequestContext, TransactionalConnection } from '@vendure/core';

import { PartnerLifecycleMethod } from './entities/partner-lifecycle-method.entity';

@Injectable()
export class LifecycleMethodService {
    constructor(private readonly connection: TransactionalConnection) {}

    async current(ctx: RequestContext): Promise<PartnerLifecycleMethod> {
        const method = await this.connection
            .getRepository(ctx, PartnerLifecycleMethod)
            .findOne({ where: { isCurrent: true } });
        if (!method) throw new InternalServerError('No current partner lifecycle method');
        return method;
    }

    list(ctx: RequestContext): Promise<PartnerLifecycleMethod[]> {
        return this.connection
            .getRepository(ctx, PartnerLifecycleMethod)
            .find({ order: { version: 'DESC' }, take: 100 });
    }
}
