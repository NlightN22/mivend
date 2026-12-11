import { Injectable } from '@nestjs/common';
import { GlobalSettingsService, LanguageCode, RequestContext } from '@vendure/core';

import {
    clampSyncInterval,
    DEFAULT_SYNC_INTERVAL_MINUTES,
    MAX_SYNC_INTERVAL_MINUTES,
    MIN_SYNC_INTERVAL_MINUTES,
} from './partner-sync-settings-rules';

declare module '@vendure/core' {
    interface CustomGlobalSettingsFields {
        partnerSyncGroupErpId?: string | null;
        partnerSyncIntervalMinutes?: number | null;
    }
}

export const partnerSyncCustomFields = [
    {
        name: 'partnerSyncGroupErpId',
        type: 'string' as const,
        nullable: true,
        internal: true,
        label: [{ languageCode: LanguageCode.en, value: 'Partner creation: counterparty group' }],
    },
    {
        name: 'partnerSyncIntervalMinutes',
        type: 'int' as const,
        nullable: true,
        internal: true,
        defaultValue: DEFAULT_SYNC_INTERVAL_MINUTES,
        min: MIN_SYNC_INTERVAL_MINUTES,
        max: MAX_SYNC_INTERVAL_MINUTES,
        label: [{ languageCode: LanguageCode.en, value: 'Partner creation: interval (minutes)' }],
    },
];

export interface PartnerSyncSettings {
    groupErpId: string | null;
    intervalMinutes: number;
}

// Both values live in the global settings (database) and are internal: the settings page mutation is the only
// writer, so no client can type a group id. An empty group id keeps the sync off.
@Injectable()
export class PartnerSyncSettingsService {
    constructor(private readonly settings: GlobalSettingsService) {}

    async read(ctx: RequestContext): Promise<PartnerSyncSettings> {
        const fields = (await this.settings.getSettings(ctx)).customFields;
        return {
            groupErpId: fields?.partnerSyncGroupErpId?.trim() || null,
            intervalMinutes: clampSyncInterval(fields?.partnerSyncIntervalMinutes),
        };
    }
}
