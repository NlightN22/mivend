import { Injectable } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { ANY_DUE_SQL } from './due-sources';

@Injectable()
export class ApprovalDueProbeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
    ) {}

    async hasDue(now: Date): Promise<boolean> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await ctxQuery<Array<{ due: boolean }>>(this.connection, ctx, ANY_DUE_SQL, [
            now,
        ]);
        return rows[0]?.due === true;
    }
}
