import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { RebateProgram } from '@mivend/plugin-rebate';
import { withAggregateLock } from 'shared';
import { Not } from 'typeorm';

import { MarketingActivity } from './marketing-activity.entity';
import type { MarketingActivityView } from './marketing-activity.types';
import { MarketingActivityService } from './marketing-activity.service';

const day = (value: string | Date): string => new Date(value).toISOString().slice(0, 10);

// A mass rebate inside an activity: the program keeps its own rules, participants and accrual, the activity only names it.
@Injectable()
export class MarketingActivityRebateService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly activities: MarketingActivityService,
    ) {}

    async setProgram(
        ctx: RequestContext,
        id: ID,
        programUuid: string | null,
        allowedPriceTypeCodes: string[],
    ): Promise<MarketingActivityView> {
        if (!ctx.userHasPermissions([CustomPermission.ManageRebateProgram.Permission])) {
            throw new UserInputError('Linking a rebate program needs the right to manage programs');
        }
        return withAggregateLock(
            this.connection,
            ctx,
            'marketing-activity-rebate-program',
            async txCtx => {
                const found = await this.activities.findOne(txCtx, id, allowedPriceTypeCodes);
                if (!found) throw new EntityNotFoundError('MarketingActivity', id);
                const repo = this.connection.getRepository(txCtx, MarketingActivity);
                const activity = await repo.findOneOrFail({ where: { id: Number(found.id) } });
                if (programUuid && found.status === 'stopped') {
                    throw new UserInputError('A program cannot be linked to a stopped activity');
                }
                if (programUuid) await this.assertLinkable(txCtx, activity, programUuid);
                activity.rebateProgramUuid = programUuid;
                await repo.save(activity);
                return (await this.activities.findOne(
                    txCtx,
                    id,
                    allowedPriceTypeCodes,
                )) as MarketingActivityView;
            },
        );
    }

    private async assertLinkable(
        ctx: RequestContext,
        activity: MarketingActivity,
        programUuid: string,
    ): Promise<void> {
        const program = await this.connection
            .getRepository(ctx, RebateProgram)
            .findOne({ where: { uuid: programUuid } });
        if (!program) throw new EntityNotFoundError('RebateProgram', programUuid);
        if (program.status === 'ended') throw new UserInputError('The rebate program has ended');
        if (
            program.periodFrom < day(activity.periodFrom) ||
            program.periodTo > day(activity.periodTo)
        ) {
            throw new UserInputError("The rebate program period must lie within the activity's");
        }
        const taken = await this.connection
            .getRepository(ctx, MarketingActivity)
            .countBy({ rebateProgramUuid: programUuid, id: Not(activity.id) });
        if (taken > 0) {
            throw new UserInputError('The rebate program already belongs to another activity');
        }
    }
}
