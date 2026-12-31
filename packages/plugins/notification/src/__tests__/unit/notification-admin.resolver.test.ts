import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import {
    NotificationAdminResolver,
    type AdministratorSubscriptionIdentity,
    administratorNotificationSubscriptionFilter,
} from '../../notification-admin.resolver';
import type { NotificationReceivedEvent } from '../../types';
import { NotificationScopeService } from '../../notification-scope.service';

// Both the notificationReceived filter and assertOwnNotification must apply the same visibility rule
// or a broadcast row could be shown in one path and rejected in the other.
describe('administratorNotificationSubscriptionFilter', () => {
    const broadcastPayload: NotificationReceivedEvent = {
        notificationReceived: {
            id: 'n-1',
            recipientType: 'administrator-broadcast',
            recipientId: null,
            sourceType: 'reservation-intervention',
        },
    };
    const ungatedBroadcastPayload: NotificationReceivedEvent = {
        notificationReceived: {
            id: 'n-4',
            recipientType: 'administrator-broadcast',
            recipientId: null,
            sourceType: 'some-ungated-type',
        },
    };
    const ownPayload: NotificationReceivedEvent = {
        notificationReceived: {
            id: 'n-2',
            recipientType: 'administrator',
            recipientId: 'admin-1',
            sourceType: 'reservation.expiring',
        },
    };
    const customerPayload: NotificationReceivedEvent = {
        notificationReceived: {
            id: 'n-3',
            recipientType: 'customer',
            recipientId: 'cust-1',
            sourceType: 'order.shipped',
        },
    };

    it('delivers a broadcast event to every connected administrator without a denylist for its sourceType', () => {
        expect(
            administratorNotificationSubscriptionFilter(
                broadcastPayload,
                {},
                {
                    recipientType: 'administrator',
                    recipientId: 'admin-1',
                },
            ),
        ).toBe(true);
        expect(
            administratorNotificationSubscriptionFilter(
                broadcastPayload,
                {},
                {
                    recipientType: 'administrator',
                    recipientId: 'admin-2',
                    deniedBroadcastSourceTypes: [],
                },
            ),
        ).toBe(true);
    });

    it('withholds a broadcast event from an administrator whose deniedBroadcastSourceTypes includes it (issue #87 audit, mivend.audit.85)', () => {
        expect(
            administratorNotificationSubscriptionFilter(
                broadcastPayload,
                {},
                {
                    recipientType: 'administrator',
                    recipientId: 'admin-1',
                    deniedBroadcastSourceTypes: ['reservation-intervention'],
                },
            ),
        ).toBe(false);
    });

    it('streams an order broadcast only to an administrator who sees that order (#263)', async () => {
        const orderBroadcast = {
            notificationReceived: { ...broadcastPayload.notificationReceived, orderId: '42' },
        };
        const identity = (visible: string[]): AdministratorSubscriptionIdentity => ({
            recipientType: 'administrator',
            recipientId: 'admin-1',
            deniedBroadcastSourceTypes: [],
            canSeeBroadcast: async ref => visible.includes(ref.orderId ?? ''),
        });
        expect(
            await administratorNotificationSubscriptionFilter(orderBroadcast, {}, identity(['42'])),
        ).toBe(true);
        expect(
            await administratorNotificationSubscriptionFilter(orderBroadcast, {}, identity([])),
        ).toBe(false);
    });

    it('streams a counterparty broadcast only when the caller sees the counterparty (#276)', async () => {
        const payload = {
            notificationReceived: {
                ...broadcastPayload.notificationReceived,
                sourceType: 'payment-reconciliation',
                counterpartyId: '7',
            },
        };
        const identity = (visible: string[]): AdministratorSubscriptionIdentity => ({
            recipientType: 'administrator',
            recipientId: 'admin-1',
            canSeeBroadcast: async ref => visible.includes(ref.counterpartyId ?? ''),
        });
        expect(
            await administratorNotificationSubscriptionFilter(payload, {}, identity(['7'])),
        ).toBe(true);
        expect(await administratorNotificationSubscriptionFilter(payload, {}, identity([]))).toBe(
            false,
        );
    });

    it('withholds a scoped broadcast when the identity carries no scope check', async () => {
        const payload = {
            notificationReceived: { ...broadcastPayload.notificationReceived, counterpartyId: '7' },
        };
        expect(
            await administratorNotificationSubscriptionFilter(
                payload,
                {},
                {
                    recipientType: 'administrator',
                    recipientId: 'admin-1',
                },
            ),
        ).toBe(false);
    });

    it('still delivers an ungated-sourceType broadcast even when other sourceTypes are denied', () => {
        expect(
            administratorNotificationSubscriptionFilter(
                ungatedBroadcastPayload,
                {},
                {
                    recipientType: 'administrator',
                    recipientId: 'admin-1',
                    deniedBroadcastSourceTypes: [
                        'reservation-intervention',
                        'payment-reconciliation',
                    ],
                },
            ),
        ).toBe(true);
    });

    it('delivers an own-addressed event only to the matching administrator', () => {
        expect(
            administratorNotificationSubscriptionFilter(
                ownPayload,
                {},
                {
                    recipientType: 'administrator',
                    recipientId: 'admin-1',
                },
            ),
        ).toBe(true);
        expect(
            administratorNotificationSubscriptionFilter(
                ownPayload,
                {},
                {
                    recipientType: 'administrator',
                    recipientId: 'admin-2',
                },
            ),
        ).toBe(false);
    });

    it('never delivers anything to a non-administrator connection', () => {
        expect(
            administratorNotificationSubscriptionFilter(
                broadcastPayload,
                {},
                {
                    recipientType: 'customer',
                    recipientId: 'cust-1',
                },
            ),
        ).toBe(false);
        expect(administratorNotificationSubscriptionFilter(customerPayload, {}, undefined)).toBe(
            false,
        );
    });
});

describe('NotificationAdminResolver — assertOwnNotification with broadcast rows', () => {
    function makeResolver(
        notification: Record<string, unknown> | null,
        callerRecipientId = 'admin-9',
        visibleOrderIds: string[] = [],
        visibleCounterpartyIds: string[] | 'all' = 'all',
    ): {
        resolver: NotificationAdminResolver;
        notificationService: {
            findOne: ReturnType<typeof vi.fn>;
            resolve: ReturnType<typeof vi.fn>;
            markRead: ReturnType<typeof vi.fn>;
        };
    } {
        const notificationService = {
            findOne: vi.fn(async () => notification),
            resolve: vi.fn(async () => ({ ...notification, status: 'resolved' })),
            markRead: vi.fn(async () => ({ ...notification, status: 'read' })),
        };
        const recipientService = {
            getCurrentAdministrator: vi.fn(async () => ({
                recipientType: 'administrator' as const,
                recipientId: callerRecipientId,
            })),
        };
        const pubSub = { asyncIterableIterator: vi.fn() };
        const orderVisibility = {
            visibleIds: vi.fn(
                async (_ctx: unknown, ids: string[]) =>
                    new Set(ids.filter(id => visibleOrderIds.includes(id))),
            ),
        };
        const counterparties = {
            visibleIdsSql: vi.fn(async () =>
                visibleCounterpartyIds === 'all' ? null : { sql: 'x', params: {} },
            ),
            visibleIdsAmong: vi.fn(async (_ctx: unknown, ids: string[]) =>
                visibleCounterpartyIds === 'all'
                    ? ids
                    : ids.filter(id => visibleCounterpartyIds.includes(id)),
            ),
        };
        const resolver = new NotificationAdminResolver(
            notificationService as never,
            recipientService as never,
            { record: vi.fn() } as never,
            new NotificationScopeService(orderVisibility as never, counterparties as never),
            pubSub as never,
        );
        return { resolver, notificationService };
    }

    it('allows any administrator to resolve a broadcast notification', async () => {
        const { resolver, notificationService } = makeResolver({
            id: 'n-3',
            recipientType: 'administrator-broadcast',
            recipientId: null,
        });

        await resolver.resolveNotification({} as RequestContext, {
            id: 'n-3',
            resolution: 'fixed',
        });

        expect(notificationService.resolve).toHaveBeenCalledWith({}, 'n-3', 'fixed');
    });

    it('allows any administrator to mark a broadcast notification read', async () => {
        const { resolver, notificationService } = makeResolver({
            id: 'n-3',
            recipientType: 'administrator-broadcast',
            recipientId: null,
        });

        await resolver.markNotificationRead({} as RequestContext, { id: 'n-3' });

        expect(notificationService.markRead).toHaveBeenCalledWith({}, 'n-3');
    });

    it('acts on an order broadcast only when the caller sees that order (#263)', async () => {
        const row = {
            id: 'n-7',
            recipientType: 'administrator-broadcast',
            recipientId: null,
            orderId: '42',
        };
        const hidden = makeResolver(row);
        await expect(
            hidden.resolver.markNotificationRead({} as RequestContext, { id: 'n-7' }),
        ).rejects.toThrow();
        expect(hidden.notificationService.markRead).not.toHaveBeenCalled();

        const shown = makeResolver(row, 'admin-9', ['42']);
        await shown.resolver.markNotificationRead({} as RequestContext, { id: 'n-7' });
        expect(shown.notificationService.markRead).toHaveBeenCalledWith({}, 'n-7');
    });

    it('acts on a counterparty broadcast only when the caller sees the counterparty (#276)', async () => {
        const row = {
            id: 'n-8',
            recipientType: 'administrator-broadcast',
            recipientId: null,
            sourceType: 'payment-reconciliation',
            counterpartyId: '7',
        };
        const ctx = { userHasPermissions: () => true } as unknown as RequestContext;
        for (const act of ['markNotificationRead', 'resolveNotification'] as const) {
            const hidden = makeResolver(row, 'admin-9', [], ['8']);
            await expect(
                hidden.resolver[act](ctx, { id: 'n-8', resolution: 'x' }),
            ).rejects.toThrow();
        }
        const shown = makeResolver(row, 'admin-9', [], ['7']);
        await shown.resolver.markNotificationRead(ctx, { id: 'n-8' });
        expect(shown.notificationService.markRead).toHaveBeenCalledWith(ctx, 'n-8');
    });

    it('fails closed: a payment notice with no order and no counterparty is for unscoped staff only (#276)', async () => {
        const row = {
            id: 'n-9',
            recipientType: 'administrator-broadcast',
            recipientId: null,
            sourceType: 'payment-reconciliation',
        };
        const ctx = { userHasPermissions: () => true } as unknown as RequestContext;
        const scoped = makeResolver(row, 'admin-9', [], ['7']);
        await expect(scoped.resolver.markNotificationRead(ctx, { id: 'n-9' })).rejects.toThrow();
        const unscoped = makeResolver(row, 'admin-9', [], 'all');
        await unscoped.resolver.markNotificationRead(ctx, { id: 'n-9' });
        expect(unscoped.notificationService.markRead).toHaveBeenCalled();
    });

    it('rejects a non-owning, non-broadcast notification', async () => {
        const { resolver, notificationService } = makeResolver({
            id: 'n-4',
            recipientType: 'administrator',
            recipientId: 'admin-other',
        });

        await expect(
            resolver.markNotificationRead({} as RequestContext, { id: 'n-4' }),
        ).rejects.toThrow();
        expect(notificationService.markRead).not.toHaveBeenCalled();
    });

    it('still allows the owning administrator to act on their own non-broadcast notification', async () => {
        const { resolver, notificationService } = makeResolver(
            { id: 'n-5', recipientType: 'administrator', recipientId: 'admin-9' },
            'admin-9',
        );

        await resolver.markNotificationRead({} as RequestContext, { id: 'n-5' });

        expect(notificationService.markRead).toHaveBeenCalledWith({}, 'n-5');
    });

    // issue #87 audit (mivend.audit.85): a gated broadcast sourceType must not be actionable by an
    // administrator lacking the resource's own read permission, even if they know its id.
    it('rejects acting on a gated-sourceType broadcast when the caller lacks the required permission', async () => {
        const { resolver, notificationService } = makeResolver({
            id: 'n-6',
            recipientType: 'administrator-broadcast',
            recipientId: null,
            sourceType: 'payment-reconciliation',
        });
        const noPermissionsCtx = { userHasPermissions: () => false } as unknown as RequestContext;

        await expect(
            resolver.markNotificationRead(noPermissionsCtx, { id: 'n-6' }),
        ).rejects.toThrow();
        expect(notificationService.markRead).not.toHaveBeenCalled();
    });

    it('allows acting on a gated-sourceType broadcast when the caller holds the required permission', async () => {
        const { resolver, notificationService } = makeResolver({
            id: 'n-7',
            recipientType: 'administrator-broadcast',
            recipientId: null,
            sourceType: 'payment-reconciliation',
        });
        const withPermissionCtx = {
            userHasPermissions: () => true,
        } as unknown as RequestContext;

        await resolver.markNotificationRead(withPermissionCtx, { id: 'n-7' });

        expect(notificationService.markRead).toHaveBeenCalledWith(withPermissionCtx, 'n-7');
    });
});
