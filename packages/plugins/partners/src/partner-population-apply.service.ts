import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { lockAggregates } from 'shared';
import { In, IsNull } from 'typeorm';

import { Partner } from './entities/partner.entity';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerRefusalError } from './partner-errors';
import { linkLockKey, PartnerLinkService } from './partner-link.service';
import {
    buildPopulation,
    DEFAULT_SIZE_LIMIT,
    type PopulationComponent,
} from './partner-population';
import {
    APPLY_BATCH_MAX,
    planBatch,
    planComponent,
    POPULATION_REASON,
    splitByCap,
} from './partner-population-plan';
import { PartnerPopulationReaderService } from './partner-population-reader.service';
import { PartnerOwnerService } from './owner/partner-owner.service';
import { PartnerScopeService } from './partner-scope.service';
import { PartnerStructureLogService } from './partner-structure-log.service';

export interface PopulationApplyOptions {
    groupErpId: string;
    sizeLimit?: number | null;
    maxComponents: number;
    confirmPartners: number;
}

export interface PopulationApplyResult {
    written: number;
    counterpartiesLinked: number;
    skipped: number;
    remaining: number;
    tooLarge: number;
    withoutValidTaxId: number;
}

// Writes the partners the preview counted; never runs on its own, every call is an explicit admin request.
@Injectable()
export class PartnerPopulationApplyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly reader: PartnerPopulationReaderService,
        private readonly scopes: PartnerScopeService,
        private readonly owners: PartnerOwnerService,
        private readonly links: PartnerLinkService,
        private readonly log: PartnerStructureLogService,
    ) {}

    async apply(
        ctx: RequestContext,
        options: PopulationApplyOptions,
    ): Promise<PopulationApplyResult> {
        if (
            !Number.isInteger(options.maxComponents) ||
            options.maxComponents < 1 ||
            options.maxComponents > APPLY_BATCH_MAX
        )
            throw new UserInputError('Invalid maxComponents');
        await this.scopes.assertWholeCompany(ctx);
        const { counterparties, withoutValidTaxId } = await this.reader.read(
            ctx,
            options.groupErpId,
        );
        const sizeLimit = Math.max(options.sizeLimit ?? DEFAULT_SIZE_LIMIT, 1);
        const components = buildPopulation(counterparties, sizeLimit);
        if (components.length === 0) throw new PartnerRefusalError('populationEmpty');
        if (components.length !== options.confirmPartners)
            throw new PartnerRefusalError('populationChanged');
        const { fits, tooLarge } = splitByCap(components);
        const { batch, rest } = planBatch(fits, options.maxComponents);
        const result: PopulationApplyResult = {
            written: 0,
            counterpartiesLinked: 0,
            skipped: 0,
            remaining: rest,
            tooLarge,
            withoutValidTaxId,
        };
        for (const component of batch) {
            const linked = await this.writeComponent(ctx, component);
            if (linked === 0) result.skipped += 1;
            else {
                result.written += 1;
                result.counterpartiesLinked += linked;
            }
        }
        return result;
    }

    // One transaction per component; a counterparty linked meanwhile skips the whole component.
    private writeComponent(ctx: RequestContext, component: PopulationComponent): Promise<number> {
        const plan = planComponent(component);
        return this.connection.withTransaction(ctx, async tx => {
            await lockAggregates(this.connection, tx, plan.counterpartyIds.map(linkLockKey));
            const taken = await this.connection
                .getRepository(tx, PartnerCounterparty)
                .count({ where: { counterpartyId: In(plan.counterpartyIds), validTo: IsNull() } });
            if (taken > 0) return 0;
            const actor = await this.scopes.currentAdministratorId(tx);
            const saved = await this.connection.getRepository(tx, Partner).save(
                new Partner({
                    ...plan.partner,
                    number: await this.numbering.next(tx, 'partner'),
                }),
            );
            await this.owners.assignInitial(tx, Number(saved.id), plan.ownerAdministratorId, actor);
            for (const id of plan.counterpartyIds)
                await this.links.insertOpen(tx, Number(saved.id), id, actor);
            await this.log.record(tx, {
                operation: 'populate',
                reason: POPULATION_REASON,
                partnerIds: [Number(saved.id)],
                counterpartyIds: plan.counterpartyIds,
            });
            return plan.counterpartyIds.length;
        });
    }
}
