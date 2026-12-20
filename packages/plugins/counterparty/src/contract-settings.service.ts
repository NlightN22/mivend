import { Injectable } from '@nestjs/common';
import { GlobalSettingsService, RequestContext } from '@vendure/core';

export const DEFAULT_CONTRACT_MAX_TERM_MONTHS = 12;
export const DEFAULT_CONTRACT_EXPIRING_DAYS = 30;
export const DEFAULT_CONTRACT_REMINDER_DAYS: readonly number[] = [14, 7];

declare module '@vendure/core' {
    interface CustomGlobalSettingsFields {
        contractMaxTermMonths?: number | null;
        contractExpiringDays?: number | null;
        contractReminderDays?: number[] | null;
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

    // Days before the deadline, ascending; an unset value takes the default, an empty list sends no reminder.
    async reminderDays(ctx: RequestContext): Promise<number[]> {
        const s = await this.settings.getSettings(ctx);
        const days = s.customFields?.contractReminderDays ?? DEFAULT_CONTRACT_REMINDER_DAYS;
        return [...new Set(days.map(Number).filter(d => Number.isInteger(d) && d > 0))].sort(
            (a, b) => a - b,
        );
    }
}
