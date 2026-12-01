import { Injectable, Logger, OnApplicationBootstrap, Type } from '@nestjs/common';
import { ProcessContext, RequestContext } from '@vendure/core';

import { NotificationTypeSettingService } from './notification-type-setting.service';

// A sender plugin lists its type codes as a provider; the settings screen then shows them.
export function registerNotificationTypes(codes: string[]): Type<OnApplicationBootstrap> {
    @Injectable()
    class NotificationTypeRegistrar implements OnApplicationBootstrap {
        constructor(
            private readonly settings: NotificationTypeSettingService,
            private readonly processContext: ProcessContext,
        ) {}

        async onApplicationBootstrap(): Promise<void> {
            if (this.processContext.isWorker) return;
            for (const code of codes) {
                try {
                    await this.settings.register(RequestContext.empty(), code);
                } catch (error) {
                    Logger.error(
                        `Could not register notification type ${code}: ${String(error)}`,
                        'NotificationTypeRegistrar',
                    );
                }
            }
        }
    }
    return NotificationTypeRegistrar;
}
