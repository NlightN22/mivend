import { describe, it, expect, vi } from 'vitest';
import { OrderDeliveryEditedEvent } from '@mivend/plugin-reservation';
import {
    OrderApprovalOverriddenEvent,
    OrderApprovalResolvedEvent,
} from '@mivend/plugin-external-approvals';
import { APPROVAL_SKIP_REASON } from '../../order-checks/approval-send-hold';
import { HeldSendRedriveService } from '../../order-checks/held-send-redrive.service';
import {
    COURIER_POINT_UNCONFIRMED_SKIP_REASON,
    COURIER_WITHOUT_POINT_SKIP_REASON,
} from '../../order-submitted.builder';

describe('HeldSendRedriveService on a staff delivery edit', () => {
    it("rebuilds the order's courier-without-point skipped row right away", async () => {
        const handlers = new Map<unknown, (e: unknown) => unknown>();
        const eventBus = {
            ofType: (cls: unknown) => ({
                subscribe: (fn: (e: unknown) => unknown) => handlers.set(cls, fn),
            }),
        };
        const query = vi.fn().mockResolvedValue([{ id: '11' }]);
        const connection = { getRepository: () => ({ query }) };
        const recovery = { rebuildSkipped: vi.fn().mockResolvedValue('queued') };
        const service = new HeldSendRedriveService(
            eventBus as never,
            connection as never,
            recovery as never,
            { create: vi.fn().mockResolvedValue({}) } as never,
            { instanceType: 'central' } as never,
        );
        service.onApplicationBootstrap();

        await handlers.get(OrderDeliveryEditedEvent)?.({ orderId: 7 });

        const params = query.mock.calls[0][1] as unknown[];
        expect(params[1]).toBe('7');
        expect(params[3]).toBe(COURIER_WITHOUT_POINT_SKIP_REASON);
        expect(params[4]).toBe(COURIER_POINT_UNCONFIRMED_SKIP_REASON);
        expect(recovery.rebuildSkipped).toHaveBeenCalledWith({}, 11);
    });

    it.each([OrderApprovalResolvedEvent, OrderApprovalOverriddenEvent])(
        'rebuilds an approval skip of that order on %o and never on a staff confirmation filter alone',
        async eventClass => {
            const handlers = new Map<unknown, (e: unknown) => unknown>();
            const eventBus = {
                ofType: (cls: unknown) => ({
                    subscribe: (fn: (e: unknown) => unknown) => handlers.set(cls, fn),
                }),
            };
            const query = vi.fn().mockResolvedValue([{ id: '12' }]);
            const recovery = { rebuildSkipped: vi.fn().mockResolvedValue('queued') };
            new HeldSendRedriveService(
                eventBus as never,
                { getRepository: () => ({ query }) } as never,
                recovery as never,
                { create: vi.fn().mockResolvedValue({}) } as never,
                { instanceType: 'central' } as never,
            ).onApplicationBootstrap();

            await handlers.get(eventClass)?.({ orderId: 9 });

            const [sql, params] = query.mock.calls[0] as [string, unknown[]];
            expect(params[1]).toBe('9');
            expect(params[5]).toBe(APPROVAL_SKIP_REASON);
            expect(sql).toContain("IN ('AWAITING_APPROVAL', 'NEEDS_MANAGER_DECISION')");
            expect(recovery.rebuildSkipped).toHaveBeenCalledWith({}, 12);
        },
    );
});
