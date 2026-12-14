import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const preview = vi.fn();
const request = vi.fn();
vi.mock('../../api/contractLimitChange', () => ({
    previewLimitChange: (input: unknown) => preview(input),
    requestLimitChange: (input: unknown) => request(input),
}));

import { AdminApiError } from '../../api/client';
import type { ContractView } from '../../api/contracts';
import { PREVIEW_DELAY_MS, useLimitChangeForm } from '../../composables/useLimitChangeForm';

const contract = (over: Partial<ContractView>): ContractView =>
    ({
        id: '1',
        number: '100',
        name: 'Main',
        counterpartyId: '9',
        currency: 'RUB',
        erpId: 'e1',
        isActive: true,
        creditLimit: '1000.00',
        debtDaysLimit: 30,
        ...over,
    }) as ContractView;

const REASON = 'The client now orders twice as much each month and pays on time';
const clean = { valid: true, currency: 'RUB', lines: [], violations: [] };
const breach = {
    valid: false,
    currency: 'RUB',
    lines: [],
    violations: [{ code: 'COUNTERPARTY_DAYS_EXCEEDED' }],
};
const settle = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(PREVIEW_DELAY_MS + 10);
};

beforeEach(() => {
    vi.useFakeTimers();
    preview.mockReset().mockResolvedValue(clean);
    request.mockReset().mockResolvedValue({ number: '7' });
});
afterEach(() => vi.useRealTimers());

describe('useLimitChangeForm', () => {
    it('offers only active, same-currency contracts the ERP knows, other than this one', () => {
        const form = useLimitChangeForm(contract({}), [
            contract({}),
            contract({ id: '2' }),
            contract({ id: '3', currency: 'USD' }),
            contract({ id: '4', erpId: null }),
            contract({ id: '5', isActive: false }),
        ]);
        expect(form.addable.value.map(c => c.id)).toEqual(['2']);
        form.addRow('2');
        expect(form.addable.value).toEqual([]);
        form.removeRow('1');
        expect(form.rows.value.map(r => r.contractId)).toEqual(['1', '2']);
        form.removeRow('2');
        expect(form.rows.value).toHaveLength(1);
    });

    it('raises the main contract in the same request, adding its row when needed', () => {
        const form = useLimitChangeForm(contract({ id: '2', debtDaysLimit: 70 }), [
            contract({ id: '1' }),
            contract({ id: '3', currency: 'USD' }),
        ]);
        expect(form.mainState('1')).toBe('addable');
        expect(form.mainState('3')).toBe('unavailable');
        form.raiseMain('1', 70);
        expect(form.mainState('1')).toBe('added');
        form.raiseMain('1', 80);
        expect(form.rows.value.map(r => [r.contractId, r.days])).toEqual([
            ['2', '70'],
            ['1', '80'],
        ]);
    });

    it('asks for one preview after a pause in typing, and not for an untouched form', async () => {
        const form = useLimitChangeForm(contract({}), []);
        await settle();
        expect(preview).not.toHaveBeenCalled();
        form.rows.value = [{ ...form.rows.value[0]!, limit: '2000' }];
        form.rows.value = [{ ...form.rows.value[0]!, limit: '2500' }];
        await settle();
        expect(preview).toHaveBeenCalledTimes(1);
        expect(preview.mock.calls[0]![0].lines).toEqual([
            { contractId: '1', requestedLimit: '2500', requestedDebtDays: null },
        ]);
    });

    it('blocks sending on a violation and without a justification, allows it when both are clear', async () => {
        preview.mockResolvedValue(breach);
        const form = useLimitChangeForm(contract({}), []);
        form.rows.value = [{ ...form.rows.value[0]!, days: '90' }];
        form.justification.value = REASON;
        await settle();
        expect(form.canSend.value).toBe(false);
        expect(await form.submit()).toBeNull();
        expect(request).not.toHaveBeenCalled();

        preview.mockResolvedValue(clean);
        form.rows.value = [{ ...form.rows.value[0]!, days: '45' }];
        form.justification.value = '  ';
        await settle();
        expect(form.canSend.value).toBe(false);
        form.justification.value = 'too short';
        expect(form.canSend.value).toBe(false);
        form.justification.value = `${REASON} <what happens without it>`;
        expect(form.canSend.value).toBe(false);
        form.justification.value = REASON;
        expect(form.canSend.value).toBe(true);
        expect(await form.submit()).toEqual({ number: '7' });
        expect(request.mock.calls[0]![0].justification).toBe(REASON);
    });

    it('does not send while a newer preview is pending', async () => {
        const form = useLimitChangeForm(contract({}), []);
        form.justification.value = REASON;
        form.rows.value = [{ ...form.rows.value[0]!, limit: '2000' }];
        await settle();
        expect(form.canSend.value).toBe(true);
        form.rows.value = [{ ...form.rows.value[0]!, limit: '3000' }];
        await Promise.resolve();
        expect(form.canSend.value).toBe(false);
    });

    it('reports a failed preview and a refused send without throwing', async () => {
        preview.mockRejectedValue(new Error('down'));
        const form = useLimitChangeForm(contract({}), []);
        form.rows.value = [{ ...form.rows.value[0]!, limit: '2000' }];
        await settle();
        expect(form.previewFailed.value).toBe(true);
        expect(form.canSend.value).toBe(false);

        preview.mockResolvedValue(clean);
        form.rows.value = [{ ...form.rows.value[0]!, limit: '2100' }];
        form.justification.value = REASON;
        await settle();
        request.mockRejectedValue(
            Object.assign(Object.create(AdminApiError.prototype) as AdminApiError, {
                message: 'refused',
            }),
        );
        expect(await form.submit()).toBeNull();
        expect(form.failure.value).toBe('refused');
    });
});
