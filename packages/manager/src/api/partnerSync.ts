import { adminApi, AdminApiError } from './client';
import {
    PartnerSyncSettingsDocument,
    SetPartnerSyncSettingsDocument,
    type PartnerSyncFieldsFragment,
} from './generated/graphql';

export type PartnerSyncSettings = PartnerSyncFieldsFragment;

export const MIN_SYNC_INTERVAL = 5;
export const MAX_SYNC_INTERVAL = 1440;

const SYNC_ERRORS: Record<string, string> = {
    PARTNER_SYNC_GROUP_UNKNOWN: 'partnerSync.errors.groupUnknown',
    PARTNER_SYNC_INTERVAL_INVALID: 'partnerSync.errors.intervalInvalid',
};

export function syncErrorKey(error: unknown): string {
    const code = error instanceof AdminApiError ? error.code : undefined;
    return (code && SYNC_ERRORS[code]) || 'partnerSync.errors.failed';
}

export async function fetchPartnerSyncSettings(): Promise<PartnerSyncSettings> {
    return (await adminApi(PartnerSyncSettingsDocument)).partnerSyncSettings;
}

// A null group turns the creation off; a null interval keeps the stored one.
export async function savePartnerSyncSettings(
    groupErpId: string | null,
    intervalMinutes: number | null,
): Promise<PartnerSyncSettings> {
    return (await adminApi(SetPartnerSyncSettingsDocument, { groupErpId, intervalMinutes }))
        .setPartnerSyncSettings;
}
