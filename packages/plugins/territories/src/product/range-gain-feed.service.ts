import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { EffectiveDateService } from '../effective-date.service';
import { Territory } from '../entities/territory.entity';
import { TOP_ERP_ID_SQL } from '../hierarchy-top-sql';
import { RangeGainReadService } from './range-gain-read.service';

export interface RangeGainFeedItem {
    territoryUuid: string;
    territoryName: string;
    productCount: number;
    sampleProducts: string[];
}

const MAX_FEED_TERRITORIES = 500;
const SAMPLES = 10;
const RECIPIENT_CEILING = 5_000;
const LOGGED_TERRITORIES = 20;

// The head of the territory; a head without an ERP id is a data error and goes to the top of the hierarchy.
const ASSIGNEE_SQL = `COALESCE((SELECT NULLIF(a."customFieldsErpid", '') FROM "administrator" a
    WHERE a."id"::text = t."headAdministratorId" AND a."deletedAt" IS NULL), ${TOP_ERP_ID_SQL})`;

const OPEN_GAINS = `FROM territory_product_violation v JOIN territory t ON t.id = v."territoryId"
    WHERE v.type = 'gain' AND v.status = 'open' AND t.status = 'active'`;

// What the heads have to look at: the territories with an open gain, recounted now.
@Injectable()
export class RangeGainFeedService {
    private readonly logger = new Logger('TerritoryRangeGains');

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly gains: RangeGainReadService,
        private readonly dates: EffectiveDateService,
    ) {}

    async recipients(ctx: RequestContext): Promise<string[]> {
        const rows = await ctxQueryBounded<{ id: string | null; territoryIds: number[] }>(
            this.connection,
            ctx,
            `SELECT ${ASSIGNEE_SQL} AS id, (array_agg(t.id ORDER BY t.id))[1:${LOGGED_TERRITORIES}] AS "territoryIds"
             ${OPEN_GAINS} GROUP BY 1`,
            [],
            RECIPIENT_CEILING,
        );
        for (const row of rows) {
            if (row.id !== null) continue;
            this.logger.warn(
                `No range gain task: the head has no ERP id and the hierarchy has no single top (territories ${row.territoryIds.join(', ')})`,
            );
        }
        return rows.flatMap(row => (row.id === null ? [] : [row.id]));
    }

    async listForRecipient(ctx: RequestContext, erpId: string): Promise<RangeGainFeedItem[]> {
        const rows = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT * FROM (SELECT t.id ${OPEN_GAINS} AND ${ASSIGNEE_SQL} = $1
             ORDER BY t.name, t.id LIMIT ${MAX_FEED_TERRITORIES}) q`,
            [erpId],
            MAX_FEED_TERRITORIES,
        );
        const items: RangeGainFeedItem[] = [];
        for (const { id } of rows) {
            const territory = await this.connection
                .getRepository(ctx, Territory)
                .findOneByOrFail({ id });
            const day = await this.dates.productBoundary(ctx, territory, null);
            const page = await this.gains.list(ctx, id, day, {
                search: '',
                skip: 0,
                take: SAMPLES,
            });
            if (page.totalItems === 0) continue;
            items.push({
                territoryUuid: territory.uuid,
                territoryName: territory.name,
                productCount: page.totalItems,
                sampleProducts: page.items.map(item => item.name || item.code || item.id),
            });
        }
        return items;
    }
}
