import { adminApi } from './client';
import {
    NotificationTypeSettingsDocument,
    SetNotificationTypeEnabledFromDocument,
    type NotificationTypeSettingFieldsFragment,
} from './generated/graphql';

export type NotificationTypeSetting = NotificationTypeSettingFieldsFragment;

export async function fetchNotificationTypeSettings(): Promise<NotificationTypeSetting[]> {
    return (await adminApi(NotificationTypeSettingsDocument)).notificationTypeSettings;
}

export async function setNotificationTypeEnabledFrom(
    code: string,
    enabledFrom: string | null,
): Promise<NotificationTypeSetting> {
    return (await adminApi(SetNotificationTypeEnabledFromDocument, { code, enabledFrom }))
        .setNotificationTypeEnabledFrom;
}
