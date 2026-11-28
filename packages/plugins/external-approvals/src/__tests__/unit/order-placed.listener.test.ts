import { describe, expect, it, vi } from 'vitest';

import { OrderPlacedApprovalListener } from '../../order-placed.listener';

function setup(instanceType: 'central' | 'branch'): {
    subject: { next: (event: unknown) => void };
    requests: { ensureRequested: ReturnType<typeof vi.fn> };
} {
    let handler: (event: unknown) => void = () => undefined;
    const subject = { next: (event: unknown) => handler(event) };
    const eventBus = { ofType: () => ({ subscribe: (fn: typeof handler) => (handler = fn) }) };
    const requests = { ensureRequested: vi.fn().mockResolvedValue('created') };
    new OrderPlacedApprovalListener(eventBus as never, requests as never, {
        instanceType,
    }).onApplicationBootstrap();
    return { subject, requests };
}

describe('OrderPlacedApprovalListener', () => {
    it('asks for a request after a placement on the central instance', async () => {
        const { subject, requests } = setup('central');
        subject.next({ ctx: { id: 'ctx' }, order: { id: 42 } });
        await Promise.resolve();
        expect(requests.ensureRequested).toHaveBeenCalledWith({ id: 'ctx' }, 42);
    });

    it('does nothing on a branch', () => {
        const { subject, requests } = setup('branch');
        subject.next({ ctx: {}, order: { id: 1 } });
        expect(requests.ensureRequested).not.toHaveBeenCalled();
    });
});
