import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext, Transaction } from '@vendure/core';

import { NotificationTypeSetting } from './entities/notification-type-setting.entity';
import { NotificationTypeSettingService } from './notification-type-setting.service';

// Global settings with no row scope: native settings permissions, like the retention rules.
@Resolver()
export class NotificationTypeSettingResolver {
    constructor(private readonly service: NotificationTypeSettingService) {}

    @Query()
    @Allow(Permission.ReadSettings)
    notificationTypeSettings(@Ctx() ctx: RequestContext): Promise<NotificationTypeSetting[]> {
        return this.service.list(ctx);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateSettings)
    setNotificationTypeEnabledFrom(
        @Ctx() ctx: RequestContext,
        @Args() args: { code: string; enabledFrom?: string | null },
    ): Promise<NotificationTypeSetting> {
        return this.service.setEnabledFrom(ctx, args.code, args.enabledFrom ?? null);
    }
}
