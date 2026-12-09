import { Injectable } from '@nestjs/common';
import { GlobalSettingsService, RequestContext } from '@vendure/core';

export const DEFAULT_CONTRACT_MAX_TERM_MONTHS = 12;
export const DEFAULT_CONTRACT_EXPIRING_DAYS = 30;

declare module '@vendure/core' {
    interface CustomGlobalSettingsFields {
        contractMaxTermMonths?: number | null;
        contractExpiringDays?: number | null;
    }
}

// Both values live in the global settings (database); the defaults only seed an unset value.
@Injectable()
export class ContractSettingsService {
    constructor(private settings: GlobalSettingsService) {}

    async maxTermMonths(ctx: RequestContext): Promise<number> {
        const s = await this.settings.getSettings(ctx);
        return s.customFields?.contractMaxTermMonths ?? DEFAULT_CONTRACT_MAX_TERM_MONTHS;
    }

    async expiringDays(ctx: RequestContext): Promise<number> {
        const s = await this.settings.getSettings(ctx);
        return s.customFields?.contractExpiringDays ?? DEFAULT_CONTRACT_EXPIRING_DAYS;
    }
}
