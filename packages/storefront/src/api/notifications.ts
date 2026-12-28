import type {
    NotificationFetchOptions,
    NewNotification,
    NotificationItem,
    NotificationPage,
    NotificationTransport,
} from '@mivend/ui-kit';
import { i18n } from '../i18n';
import { formatDate } from '../i18n/format';
import { shopApi } from './client';
import { getNotificationsWsClient } from './notificationsWsClient';
import {
    CreateClientNotificationDocument,
    MarkNotificationReadDocument,
    NotificationReceivedDocument,
    NotificationsDocument,
    ResolveNotificationDocument,
    type NotificationFieldsFragment,
    type NotificationReceivedSubscription,
    NotificationKind as GeneratedNotificationKind,
    NotificationStatus as GeneratedNotificationStatus,
} from './generated/graphql';

// Codegen emits branded enums and optional fields that can be undefined; ui-kit's NotificationItem
// is client-free and needs plain literals and null, so normalize here, not loosen its types.
const EMAIL_CONFIRMATION_SOURCE = 'email-confirmation';
const RESERVATION_RELEASED_SOURCE = 'reservation-released';
const CANCEL_WARNING_SOURCE = 'order-cancel-warning';
const COMMITMENT_SHORTFALL_SOURCE = 'contract-commitment-shortfall-client';
const COMMITMENT_FORECAST_SOURCE = 'contract-commitment-forecast-client';
const REBATE_REPORT_SOURCE = 'rebate-accrual-report';

function localizedText(
    sourceType: string,
    sourceId: string,
    message: string,
): { title: string; message: string } | null {
    if (sourceType === EMAIL_CONFIRMATION_SOURCE) {
        return {
            title: i18n.global.t('notifications.emailConfirmation.title'),
            message: i18n.global.t('notifications.emailConfirmation.message'),
        };
    }
    if (sourceType === RESERVATION_RELEASED_SOURCE) {
        // sourceId is `<order number>:<timestamp>`.
        const order = sourceId.split(':')[0];
        return {
            title: i18n.global.t('notifications.reservationReleased.title'),
            message: i18n.global.t('notifications.reservationReleased.message', { order }),
        };
    }
    if (sourceType === CANCEL_WARNING_SOURCE) {
        // The server stores `<order number>|<cancel time, ISO>`.
        const [order = '', at = ''] = message.split('|');
        return {
            title: i18n.global.t('notifications.cancelWarning.title'),
            message: i18n.global.t('notifications.cancelWarning.message', {
                order,
                date: formatDate(at),
            }),
        };
    }
    if (sourceType === COMMITMENT_SHORTFALL_SOURCE) {
        // The server stores `<commitment number>|<percent>|<counterparty name>`.
        const [commitment = '', percent = ''] = message.split('|');
        return {
            title: i18n.global.t('notifications.commitmentShortfall.title'),
            message: i18n.global.t('notifications.commitmentShortfall.message', {
                commitment,
                percent,
            }),
        };
    }
    if (sourceType === COMMITMENT_FORECAST_SOURCE) {
        // The server stores `<commitment number>|<forecast percent>|<counterparty name>|<end date>`.
        const [commitment = '', percent = '', , end = ''] = message.split('|');
        return {
            title: i18n.global.t('notifications.commitmentForecast.title'),
            message: i18n.global.t('notifications.commitmentForecast.message', {
                commitment,
                percent,
                date: end ? formatDate(`${end}T00:00:00`) : '',
            }),
        };
    }
    if (sourceType === REBATE_REPORT_SOURCE) {
        // The server stores `<agreement>|<month>|<accrued in the month>|<accrued to date>|<currency>`.
        const [agreement = '', month = '', inMonth = '', toDate = '', currency = ''] =
            message.split('|');
        const values = { agreement, month, inMonth, toDate, currency };
        return {
            title: i18n.global.t('notifications.rebateReport.title', values),
            message: i18n.global.t('notifications.rebateReport.message', values),
        };
    }
    return null;
}

function toNotificationItem(fragment: NotificationFieldsFragment): NotificationItem {
    const localized = localizedText(fragment.sourceType, fragment.sourceId ?? '', fragment.message);
    return {
        id: fragment.id,
        kind: fragment.kind as unknown as NotificationItem['kind'],
        sourceType: fragment.sourceType,
        sourceId: fragment.sourceId ?? null,
        title: localized?.title ?? fragment.title,
        message: localized?.message ?? fragment.message,
        status: fragment.status as unknown as NotificationItem['status'],
        readAt: fragment.readAt ?? null,
        resolvedAt: fragment.resolvedAt ?? null,
        resolution: fragment.resolution ?? null,
        createdAt: fragment.createdAt,
    };
}

export async function fetchNotifications(
    opts: NotificationFetchOptions = {},
): Promise<NotificationPage> {
    const result = await shopApi(NotificationsDocument, {
        options: {
            ...opts,
            status: opts.status ? (opts.status as GeneratedNotificationStatus) : undefined,
        },
    });
    return {
        items: result.notifications.items.map(toNotificationItem),
        totalItems: result.notifications.totalItems,
    };
}

function subscribeToNotifications(onReceived: (item: NotificationItem) => void): () => void {
    return getNotificationsWsClient().subscribe<NotificationReceivedSubscription>(
        { query: NotificationReceivedDocument.toString() },
        {
            next: result => {
                if (result.data) {
                    onReceived(toNotificationItem(result.data.notificationReceived));
                }
            },
            error: err => {
                console.error('Notification subscription error', err);
            },
            complete: () => undefined,
        },
    );
}

async function createNotification(input: NewNotification): Promise<NotificationItem | null> {
    const result = await shopApi(CreateClientNotificationDocument, {
        input: { ...input, kind: input.kind as unknown as GeneratedNotificationKind },
    });
    return result.createClientNotification
        ? toNotificationItem(result.createClientNotification)
        : null;
}

export async function markNotificationRead(id: string): Promise<NotificationItem> {
    const result = await shopApi(MarkNotificationReadDocument, { id });
    return toNotificationItem(result.markNotificationRead);
}

async function resolveNotification(id: string, resolution: string): Promise<NotificationItem> {
    const result = await shopApi(ResolveNotificationDocument, { id, resolution });
    return toNotificationItem(result.resolveNotification);
}

export const notificationTransport: NotificationTransport = {
    fetch: fetchNotifications,
    create: createNotification,
    subscribe: subscribeToNotifications,
    markRead: markNotificationRead,
    resolve: resolveNotification,
};
