import { describe, expect, it, vi } from 'vitest';

import { OrderSendHoldService } from '../../order-checks/order-send-hold.service';

function service(run: () => Promise<{ strongestConsequence: string | null }>): {
    sendHold: OrderSendHoldService;
    recordFailure: ReturnType<typeof vi.fn>;
} {
    const recordFailure = vi.fn();
    return { sendHold: new OrderSendHoldService({ run, recordFailure } as never), recordFailure };
}

describe('OrderSendHoldService.isHeld', () => {
    it.each(['hold', 'block'])('holds on %s', async strongestConsequence => {
        const { sendHold } = service(async () => ({ strongestConsequence }));
        expect(await sendHold.isHeld({} as never, '1')).toBe(true);
    });

    it.each(['warn', 'info', null])('does not hold on %s', async strongestConsequence => {
        const { sendHold } = service(async () => ({ strongestConsequence }));
        expect(await sendHold.isHeld({} as never, '1')).toBe(false);
    });

    it('holds and records the failure when the evaluation throws (fail closed)', async () => {
        const { sendHold, recordFailure } = service(async () => {
            throw new Error('boom');
        });
        expect(await sendHold.isHeld({} as never, '1')).toBe(true);
        expect(recordFailure).toHaveBeenCalledWith('1', 'pre-send-to-erp', expect.any(Error));
    });
});
