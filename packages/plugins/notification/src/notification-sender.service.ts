import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';

import type { Notification } from './entities/notification.entity';
import { NotificationService } from './notification.service';
import type { CreateNotificationInput } from './notification.service';
import { NotificationTypeSettingService } from './notification-type-setting.service';

// The one way a plugin sends a typed notification: the source type is the type code, and nothing is
// stored while its enabling date is unset or still ahead.
@Injectable()
export class NotificationSender {
    constructor(
        private readonly notifications: NotificationService,
        private readonly settings: NotificationTypeSettingService,
    ) {}

    async send(ctx: RequestContext, input: CreateNotificationInput): Promise<Notification | null> {
        if (!(await this.settings.isEnabled(ctx, input.sourceType))) return null;
        return this.notifications.create(ctx, input);
    }
}
