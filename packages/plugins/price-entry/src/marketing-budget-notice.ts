import { Injectable, Logger } from '@nestjs/common';
import { Administrator, RequestContext, TransactionalConnection } from '@vendure/core';
import { NotificationSender } from '@mivend/plugin-notification';

import type { MarketingActivity } from './marketing-activity.entity';
import { loggerCtx } from './types';

export const MARKETING_BUDGET_NOTIFICATION_TYPE = 'marketing-budget-exhausted';

@Injectable()
export class MarketingBudgetNotice {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly sender: NotificationSender,
    ) {}

    // The person responsible is whoever filed the activity.
    async exhausted(
        ctx: RequestContext,
        activity: MarketingActivity,
        consumed: number,
    ): Promise<void> {
        const admin = await this.connection
            .getRepository(ctx, Administrator)
            .findOne({ where: { customFields: { erpId: activity.createdBy } } });
        if (!admin) {
            Logger.warn(
                `Budget of activity ${activity.number} is used up, its author is not found`,
                loggerCtx,
            );
            return;
        }
        await this.sender.send(ctx, {
            recipientType: 'administrator',
            recipientId: String(admin.id),
            kind: 'warning',
            sourceType: MARKETING_BUDGET_NOTIFICATION_TYPE,
            sourceId: activity.number,
            title: 'The budget of a marketing activity is used up',
            message: `${activity.number} ${consumed} ${String(activity.budget)}`,
        });
    }
}
