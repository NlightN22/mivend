import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ctxQuery, lockAggregates } from 'shared';

import { Partner } from './entities/partner.entity';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { linkLockKey, PartnerLinkService, unlinkLockKey } from './partner-link.service';
import { APPLY_BATCH_MAX } from './partner-population-plan';
import { STRUCTURE_BATCH_MAX } from './partner-rules';
import { PartnerScopeService } from './partner-scope.service';
import { PartnerStructureLogService } from './partner-structure-log.service';

export const ROLLED_BACK_REVIEW = 'population-rolled-back';

export interface PopulationRollbackResult {
    rolledBack: number;
    skipped: number;
    remaining: number;
    touched: number;
    tooLarge: number;
}

interface Candidate {
    logId: number;
    partnerId: number;
    counterpartyIds: number[];
}

// A populated partner is untouched when nothing but the populate row mentions it and its links are the logged ones.
const UNTOUCHED = `
    p."retiredIntoPartnerId" IS NULL AND p."updatedAt" = p."createdAt"
    AND NOT EXISTS (SELECT 1 FROM partner_structure_log m
                    WHERE m.id > l.id AND m."partnerIds" @> ARRAY[p.id])
    AND (SELECT count(*) FROM partner_counterparty c WHERE c."partnerId" = p.id)
        = cardinality(l."counterpartyIds")
    AND (SELECT count(*) FROM partner_counterparty c
         WHERE c."partnerId" = p.id AND c."validTo" IS NULL AND c."counterpartyId" = ANY(l."counterpartyIds"))
        = cardinality(l."counterpartyIds")`;
const FROM_POPULATE = `FROM partner_structure_log l JOIN partner p ON p.id = l."partnerIds"[1]
    WHERE l.operation = 'populate'`;

@Injectable()
export class PartnerPopulationRollbackService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly links: PartnerLinkService,
        private readonly log: PartnerStructureLogService,
    ) {}

    async rollback(ctx: RequestContext, maxPartners: number): Promise<PopulationRollbackResult> {
        if (!Number.isInteger(maxPartners) || maxPartners < 1 || maxPartners > APPLY_BATCH_MAX)
            throw new UserInputError('Invalid maxPartners');
        await this.scopes.assertWholeCompany(ctx);
        const candidates = await ctxQuery<Candidate[]>(
            this.connection,
            ctx,
            `SELECT l.id AS "logId", p.id AS "partnerId", l."counterpartyIds"
             ${FROM_POPULATE} AND ${UNTOUCHED}
               AND cardinality(l."counterpartyIds") <= $2 ORDER BY l.id LIMIT $1`,
            [maxPartners, STRUCTURE_BATCH_MAX],
        );
        let rolledBack = 0;
        for (const candidate of candidates) {
            if (await this.rollbackOne(ctx, candidate)) rolledBack += 1;
        }
        const [counts] = await ctxQuery<Array<{ eligible: string; large: string; open: string }>>(
            this.connection,
            ctx,
            `SELECT count(*) FILTER (WHERE ${UNTOUCHED} AND cardinality(l."counterpartyIds") <= $1) AS eligible,
                    count(*) FILTER (WHERE ${UNTOUCHED} AND cardinality(l."counterpartyIds") > $1) AS large,
                    count(*) AS open
             ${FROM_POPULATE}
               AND NOT EXISTS (SELECT 1 FROM partner_structure_log r WHERE r.id > l.id
                               AND r.operation = 'populate-rollback' AND r."partnerIds" @> ARRAY[p.id])`,
            [STRUCTURE_BATCH_MAX],
        );
        const remaining = Number(counts.eligible);
        return {
            rolledBack,
            skipped: candidates.length - rolledBack,
            remaining,
            touched: Number(counts.open) - remaining - Number(counts.large),
            tooLarge: Number(counts.large),
        };
    }

    // Partner lock first, counterparty locks after, the order every structure operation uses.
    private rollbackOne(ctx: RequestContext, candidate: Candidate): Promise<boolean> {
        return this.connection.withTransaction(ctx, async tx => {
            await lockAggregates(this.connection, tx, [unlinkLockKey(candidate.partnerId)]);
            await lockAggregates(this.connection, tx, candidate.counterpartyIds.map(linkLockKey));
            const [still] = await ctxQuery<Array<{ ok: boolean }>>(
                this.connection,
                tx,
                `SELECT true AS ok ${FROM_POPULATE} AND l.id = $1 AND ${UNTOUCHED}`,
                [candidate.logId],
            );
            if (!still) return false;
            const open = await this.connection.getRepository(tx, PartnerCounterparty).find({
                where: { partnerId: candidate.partnerId },
                take: candidate.counterpartyIds.length + 1,
            });
            for (const link of open) await this.links.closeOpen(tx, link);
            await this.connection.getRepository(tx, Partner).update(candidate.partnerId, {
                status: 'inactive',
                reviewReason: ROLLED_BACK_REVIEW,
            });
            await this.log.record(tx, {
                operation: 'populate-rollback',
                reason: 'population-rollback',
                partnerIds: [candidate.partnerId],
                counterpartyIds: candidate.counterpartyIds,
            });
            return true;
        });
    }
}
