import { Injectable } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    Allow,
    Ctx,
    GlobalSettingsService,
    Permission,
    RequestContext,
    UserInputError,
} from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

export const DEFAULT_CREDIT_WARNING_PERCENT = 80;

declare module '@vendure/core' {
    interface CustomGlobalSettingsFields {
        creditWarningPercent?: number | null;
    }
}

// One threshold for every "limit nearly used" warning; exceeding the limit is always red (docs/payments.md).
@Injectable()
export class CreditWarningService {
    constructor(private settings: GlobalSettingsService) {}

    async percent(ctx: RequestContext): Promise<number> {
        const settings = await this.settings.getSettings(ctx);
        return settings.customFields?.creditWarningPercent ?? DEFAULT_CREDIT_WARNING_PERCENT;
    }

    async setPercent(ctx: RequestContext, percent: number): Promise<number> {
        if (!Number.isInteger(percent) || percent < 1 || percent > 100) {
            throw new UserInputError('The warning threshold must be a whole percent from 1 to 100');
        }
        await this.settings.updateSettings(ctx, {
            customFields: { creditWarningPercent: percent },
        });
        return percent;
    }
}

@Resolver()
export class CreditWarningShopResolver {
    constructor(private service: CreditWarningService) {}

    @Query()
    @Allow(Permission.Public)
    creditWarningPercent(@Ctx() ctx: RequestContext): Promise<number> {
        return this.service.percent(ctx);
    }
}

@Resolver()
export class CreditWarningAdminResolver {
    constructor(private service: CreditWarningService) {}

    @Query()
    @Allow(Permission.Authenticated)
    creditWarningPercent(@Ctx() ctx: RequestContext): Promise<number> {
        return this.service.percent(ctx);
    }

    @Mutation()
    @Allow(CustomPermission.ManageCheckPolicies.Permission)
    setCreditWarningPercent(
        @Ctx() ctx: RequestContext,
        @Args() args: { percent: number },
    ): Promise<number> {
        return this.service.setPercent(ctx, args.percent);
    }
}
