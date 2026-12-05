import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { todayIso } from '../date-rules';
import { EffectiveDateService } from '../effective-date.service';
import { Territory } from '../entities/territory.entity';
import { channelLockKey } from '../territory-member.service';
import { ViolationDriftService } from './violation-drift.service';
import { ViolationNotificationService } from './violation-notification.service';
import { classifyDrift, dedupeKey, type ViolationFinding } from './violation-rules';

const BATCH = 100;
const TERRITORY_FIND = `SELECT t.id FROM territory t WHERE t.type = 'product' AND t.id > $1
    AND (t.status = 'active' OR EXISTS (SELECT 1 FROM territory_product_violation v
         WHERE v."territoryId" = t.id AND v.status = 'open'))
    ORDER BY t.id LIMIT ${BATCH}`;

export interface DetectionResult {
    opened: number;
    resolved: number;
}

// Records the drift between the rules and the materialized range as violations; the range and the slices are never written.
@Injectable()
export class ViolationDetectionService {
    private readonly logger = new Logger('TerritoryProductViolations');

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly drift: ViolationDriftService,
        private readonly notifications: ViolationNotificationService,
        private readonly dates: EffectiveDateService,
    ) {}

    async runAll(ctx: RequestContext): Promise<DetectionResult> {
        const total: DetectionResult = { opened: 0, resolved: 0 };
        const failed: string[] = [];
        let after = 0;
        for (;;) {
            const batch = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                ctx,
                TERRITORY_FIND,
                [after],
            );
            for (const { id } of batch) {
                try {
                    const one = await this.detect(ctx, id);
                    total.opened += one.opened;
                    total.resolved += one.resolved;
                } catch (error) {
                    this.logger.error(`Detection failed for territory ${id}: ${String(error)}`);
                    failed.push(String(id));
                }
                after = id;
            }
            if (batch.length < BATCH) break;
        }
        if (failed.length > 0)
            throw new Error(`Detection failed for territories ${failed.join(', ')}`);
        return total;
    }

    async detect(ctx: RequestContext, territoryId: number): Promise<DetectionResult> {
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneBy({ id: territoryId });
        if (!territory || territory.type !== 'product') return { opened: 0, resolved: 0 };
        return withAggregateLock(
            this.connection,
            ctx,
            channelLockKey(territory.channelId),
            async txCtx => {
                const fresh = await this.connection
                    .getRepository(txCtx, Territory)
                    .findOneByOrFail({ id: territoryId });
                const findings =
                    fresh.status === 'active'
                        ? classifyDrift(
                              territoryId,
                              await this.drift.measure(
                                  txCtx,
                                  territoryId,
                                  todayIso(),
                                  await this.dates.productBoundary(txCtx, fresh, null),
                              ),
                          )
                        : [];
                return this.record(txCtx, fresh, findings);
            },
        );
    }

    private async record(
        ctx: RequestContext,
        territory: Territory,
        findings: ViolationFinding[],
    ): Promise<DetectionResult> {
        let opened = 0;
        for (const finding of findings) {
            const [row] = await ctxQuery<Array<{ uuid: string; inserted: boolean }>>(
                this.connection,
                ctx,
                `INSERT INTO territory_product_violation
                   (uuid, type, "territoryId", "otherTerritoryId", "counterpartyId", "productCount", "dedupeKey", status, "detectedAt")
                 VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'open', now())
                 ON CONFLICT ("dedupeKey") WHERE status = 'open'
                 DO UPDATE SET "productCount" = EXCLUDED."productCount",
                               "counterpartyId" = EXCLUDED."counterpartyId", "updatedAt" = now()
                 RETURNING uuid, (xmax = 0) AS inserted`,
                [
                    finding.type,
                    finding.territoryId,
                    finding.otherTerritoryId,
                    finding.counterpartyId,
                    finding.productCount,
                    dedupeKey(finding),
                ],
            );
            if (row.inserted) {
                opened += 1;
                await this.notifications.notify(ctx, row.uuid, territory.name, finding);
            }
        }
        const [closed] = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            `WITH c AS (UPDATE territory_product_violation SET status = 'resolved', "resolvedAt" = now(), "updatedAt" = now()
                WHERE "territoryId" = $1 AND status = 'open' AND "dedupeKey" <> ALL($2::text[]) RETURNING id)
             SELECT count(*)::int AS n FROM c`,
            [territory.id, findings.map(dedupeKey)],
        );
        return { opened, resolved: closed.n };
    }
}
