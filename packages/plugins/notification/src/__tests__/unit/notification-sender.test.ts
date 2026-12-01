import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { NotificationSender } from '../../notification-sender.service';
import type { CreateNotificationInput } from '../../notification.service';

const ctx = {} as RequestContext;
const input: CreateNotificationInput = {
    recipientType: 'administrator-broadcast',
    kind: 'warning',
    sourceType: 'order-cancellation',
    title: 't',
    message: 'm',
};

function build(enabled: boolean): {
    sender: NotificationSender;
    create: ReturnType<typeof vi.fn>;
    isEnabled: ReturnType<typeof vi.fn>;
} {
    const create = vi.fn(async () => ({ id: 1 }));
    const isEnabled = vi.fn(async () => enabled);
    return {
        sender: new NotificationSender({ create } as never, { isEnabled } as never),
        create,
        isEnabled,
    };
}

describe('NotificationSender', () => {
    it('stores the notification when its type is enabled, asking by the source type', async () => {
        const { sender, create, isEnabled } = build(true);
        await expect(sender.send(ctx, input)).resolves.toEqual({ id: 1 });
        expect(isEnabled).toHaveBeenCalledWith(ctx, 'order-cancellation');
        expect(create).toHaveBeenCalledWith(ctx, input);
    });

    it('stores nothing when the type has no enabling date yet or is not registered', async () => {
        const { sender, create } = build(false);
        await expect(sender.send(ctx, input)).resolves.toBeNull();
        expect(create).not.toHaveBeenCalled();
    });
});
