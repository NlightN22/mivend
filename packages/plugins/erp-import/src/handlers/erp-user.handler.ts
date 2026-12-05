import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { UserEnrichmentService } from '@mivend/plugin-access-control';

import type { ErpUserRecord } from '../types-staff-records';

@Injectable()
export class ErpUserHandler {
    constructor(private readonly users: UserEnrichmentService) {}

    async upsert(ctx: RequestContext, record: ErpUserRecord): Promise<void> {
        await this.users.linkAndEnrich(ctx, record);
    }
}
