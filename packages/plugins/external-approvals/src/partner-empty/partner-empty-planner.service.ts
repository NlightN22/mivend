import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { PartnerEmptyPort } from '@mivend/plugin-partners';
import { ctxQueryBounded } from 'shared';

import { loggerCtx } from '../types';

const MAX_OPEN = 5_000;

// Daily pass over partners with an open task: a link, a deactivation or nothing left attached ends it, new facts update it.
@Injectable()
export class PartnerEmptyPlannerService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly empty: PartnerEmptyPort,
        private readonly requestContextService: RequestContextService,
    ) {}

    async planAll(): Promise<{ partners: number; failed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT p.id FROM external_partner_empty_task t JOIN partner p ON p.uuid = t."partnerUuid" WHERE t.status = 'open'`,
            [],
            MAX_OPEN,
        );
        let failed = 0;
        for (const { id } of rows) {
            try {
                await this.empty.evaluate(ctx, id, { dryRun: false, allowTask: true });
            } catch (error) {
                failed += 1;
                Logger.error(
                    `Partner empty task pass failed for ${id}: ${String(error)}`,
                    loggerCtx,
                );
            }
        }
        if (failed > 0) throw new Error(`Partner empty task pass failed for ${failed} partner(s)`);
        return { partners: rows.length, failed };
    }
}
