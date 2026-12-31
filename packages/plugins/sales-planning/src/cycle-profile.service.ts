import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';

import { MAX_WINDOW_MONTHS } from './cycle-window-rules';
import { SalesPartnerCycleProfile } from './entities/sales-partner-cycle-profile.entity';
import { SalesPlanPartnerAccessService } from './sales-plan-partner-access.service';

export interface CycleProfileDto {
    partnerId: string;
    orderCycleMonths: number | null;
    tenderDriven: boolean;
}

@Injectable()
export class CycleProfileService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: SalesPlanPartnerAccessService,
    ) {}

    async get(ctx: RequestContext, partnerId: string): Promise<CycleProfileDto> {
        await this.partners.assertVisible(ctx, [partnerId]);
        const row = await this.connection
            .getRepository(ctx, SalesPartnerCycleProfile)
            .findOneBy({ partnerUuid: partnerId });
        return {
            partnerId,
            orderCycleMonths: row?.orderCycleMonths ?? null,
            tenderDriven: row?.tenderDriven ?? false,
        };
    }

    async set(ctx: RequestContext, input: CycleProfileDto): Promise<CycleProfileDto> {
        const months = input.orderCycleMonths;
        if (
            months !== null &&
            (!Number.isInteger(months) || months < 1 || months > MAX_WINDOW_MONTHS)
        ) {
            throw new UserInputError('The order cycle is 1 to 12 months');
        }
        await this.partners.assertVisible(ctx, [input.partnerId]);
        await this.connection.getRepository(ctx, SalesPartnerCycleProfile).upsert(
            {
                partnerUuid: input.partnerId,
                orderCycleMonths: months,
                tenderDriven: input.tenderDriven,
            },
            ['partnerUuid'],
        );
        return input;
    }
}
