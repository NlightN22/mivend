import { describe, expect, it, vi } from 'vitest';

import { OrderSendHoldService } from '../../order-checks/order-send-hold.service';

function service(run: () => Promise<{ findings: { checkCode: string; consequence: string }[] }>): {
    sendHold: OrderSendHoldService;
    recordFailure: ReturnType<typeof vi.fn>;
} {
    const recordFailure = vi.fn();
    return { sendHold: new OrderSendHoldService({ run, recordFailure } as never), recordFailure };
}

const finding = (consequence: string) => async () => ({
    findings: [{ checkCode: 'order.some', consequence }],
});

describe('OrderSendHoldService.holds', () => {
    it.each(['hold', 'block'])('holds on %s', async consequence => {
        const { sendHold } = service(finding(consequence));
        expect(await sendHold.holds({} as never, '1')).toEqual({
            codes: new Set(['order.some']),
            failed: false,
        });
    });

    it.each(['warn', 'info', 'require-approval'])('does not hold on %s', async consequence => {
        const { sendHold } = service(finding(consequence));
        expect((await sendHold.holds({} as never, '1')).codes.size).toBe(0);
    });

    it('holds and records the failure when the evaluation throws (fail closed)', async () => {
        const { sendHold, recordFailure } = service(async () => {
            throw new Error('boom');
        });
        expect((await sendHold.holds({} as never, '1')).failed).toBe(true);
        expect(recordFailure).toHaveBeenCalledWith('1', 'pre-send-to-erp', expect.any(Error));
    });
});
