import { Injectable } from '@nestjs/common';
import { GlobalSettingsService, LanguageCode, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

export const DEFAULT_SYNC_INTERVAL_MINUTES = 15;
export const MIN_SYNC_INTERVAL_MINUTES = 5;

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
        public: false,
        requiresPermission: [CustomPermission.ManagePartnerStructure.Permission],
        label: [
            {
                languageCode: LanguageCode.en,
                value: 'Partner creation: counterparty group ERP id (empty turns it off)',
            },
        ],
    },
    {
        name: 'partnerSyncIntervalMinutes',
        type: 'int' as const,
        nullable: true,
        public: false,
        requiresPermission: [CustomPermission.ManagePartnerStructure.Permission],
        defaultValue: DEFAULT_SYNC_INTERVAL_MINUTES,
        min: MIN_SYNC_INTERVAL_MINUTES,
        label: [{ languageCode: LanguageCode.en, value: 'Partner creation: interval (minutes)' }],
    },
];

export interface PartnerSyncSettings {
    groupErpId: string | null;
    intervalMinutes: number;
}

// Both values live in the global settings (database); an empty group id keeps the sync off.
@Injectable()
export class PartnerSyncSettingsService {
    constructor(private readonly settings: GlobalSettingsService) {}

    async read(ctx: RequestContext): Promise<PartnerSyncSettings> {
        const fields = (await this.settings.getSettings(ctx)).customFields;
        return {
            groupErpId: fields?.partnerSyncGroupErpId?.trim() || null,
            intervalMinutes: Math.max(
                fields?.partnerSyncIntervalMinutes ?? DEFAULT_SYNC_INTERVAL_MINUTES,
                MIN_SYNC_INTERVAL_MINUTES,
            ),
        };
    }
}
