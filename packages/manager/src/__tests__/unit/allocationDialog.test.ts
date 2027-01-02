import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
    previewAllocation: vi.fn(),
    allocateLine: vi.fn(),
    fetchSalesPlanLines: vi.fn(),
}));
vi.mock('../../api/salesPlanAllocation', () => ({
    previewAllocation: api.previewAllocation,
    allocateLine: api.allocateLine,
}));
vi.mock('../../api/salesPlans', () => ({ fetchSalesPlanLines: api.fetchSalesPlanLines }));

import { useAllocationDialog } from '../../composables/useAllocationDialog';
import { AdminApiError } from '../../api/client';
import type { SalesPlanLine } from '../../api/salesPlans';

const parent = { id: '1', metric: 'turnover' } as SalesPlanLine;
const children = [{ id: '2' }, { id: '3' }] as SalesPlanLine[];

beforeEach(() => {
    vi.clearAllMocks();
    api.fetchSalesPlanLines.mockResolvedValue(children);
    api.previewAllocation.mockResolvedValue({ rows: [] });
    api.allocateLine.mockResolvedValue(undefined);
});

describe('useAllocationDialog', () => {
    it('reads typed figures and the reserve as kilograms for a weight KPI', async () => {
        const dialog = useAllocationDialog('10', parent, true);
        await dialog.load();
        dialog.method.value = 'manual';
        dialog.typed.value = { '2': '5,4', '3': '' };
        dialog.reserve.value = '1';
        await dialog.run();
        expect(api.previewAllocation).toHaveBeenCalledWith(
            expect.objectContaining({
                reserveAmount: 1000,
                figures: [
                    { lineId: '2', value: 5400 },
                    { lineId: '3', value: 0 },
                ],
            }),
        );
    });

    it('sends weights and the reserve in minor units, then applies the same request', async () => {
        const dialog = useAllocationDialog('10', parent);
        await dialog.load();
        dialog.typed.value = { '2': '3', '3': '' };
        dialog.reserve.value = '1,50';
        await dialog.run();
        expect(api.previewAllocation).toHaveBeenCalledWith(
            expect.objectContaining({
                method: 'weights',
                reserveAmount: 150,
                figures: [
                    { lineId: '2', value: 3 },
                    { lineId: '3', value: 0 },
                ],
                historyFrom: null,
            }),
        );
        expect(await dialog.apply()).toBe(true);
        expect(api.allocateLine).toHaveBeenCalledWith(api.previewAllocation.mock.calls[0][0]);
    });

    it('does not apply without a preview, and a changed input drops it', async () => {
        const dialog = useAllocationDialog('10', parent);
        await dialog.load();
        expect(await dialog.apply()).toBe(false);
        dialog.method.value = 'even';
        await dialog.run();
        dialog.invalidate();
        expect(await dialog.apply()).toBe(false);
        expect(api.allocateLine).not.toHaveBeenCalled();
    });

    it('refuses a weight that is not a whole number without calling the server', async () => {
        const dialog = useAllocationDialog('10', parent);
        await dialog.load();
        dialog.typed.value = { '2': '1.5' };
        await dialog.run();
        expect(dialog.errorCode.value).toBe('INVALID_INPUT');
        expect(api.previewAllocation).not.toHaveBeenCalled();
    });

    it('keeps the refusal code and the reason of an unavailable history', async () => {
        api.previewAllocation.mockRejectedValue(
            new AdminApiError('x', { code: 'HISTORY_UNAVAILABLE', reason: 'no fact source' }),
        );
        const dialog = useAllocationDialog('10', parent);
        await dialog.load();
        dialog.method.value = 'history';
        await dialog.run();
        expect(dialog.errorCode.value).toBe('HISTORY_UNAVAILABLE');
        expect(dialog.errorReason.value).toBe('no fact source');
    });
});
