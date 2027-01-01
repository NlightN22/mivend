import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ProcessContext, RequestContext } from '@vendure/core';
import { NotificationTypeSettingService } from '@mivend/plugin-notification';

import { EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { PLAN_REVIEW_KIND } from '../plan-review/plan-review-body';
import { RANGE_GAIN_TASK_KIND } from './range-gain-body';
import { SIGNED_COPY_NOTICE_KIND } from '../signed-copy-notice/signed-copy-notice-body';
import { TERRITORY_TASK_KIND } from './territory-task-body';

export const TERRITORY_TASK_NOTIFICATION_TYPE = TERRITORY_TASK_KIND;

// The sender registers its type so the settings screen lists it; the enabling date is set there.
@Injectable()
export class TerritoryTaskTypeRegistrar implements OnApplicationBootstrap {
    constructor(
        private readonly settings: NotificationTypeSettingService,
        private readonly processContext: ProcessContext,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async onApplicationBootstrap(): Promise<void> {
        if (this.processContext.isWorker || this.options.instanceType !== 'central') return;
        try {
            for (const code of [
                TERRITORY_TASK_NOTIFICATION_TYPE,
                RANGE_GAIN_TASK_KIND,
                PLAN_REVIEW_KIND,
                SIGNED_COPY_NOTICE_KIND,
            ]) {
                await this.settings.register(RequestContext.empty(), code);
            }
        } catch (error) {
            const text = error instanceof Error ? error.message : String(error);
            Logger.error(`Could not register the notification type: ${text}`, loggerCtx);
        }
    }
}
