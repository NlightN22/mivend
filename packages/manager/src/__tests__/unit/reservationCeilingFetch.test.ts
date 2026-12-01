import { describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

const fetchReservationCeiling = vi.fn();
vi.mock('../../api/reservation', () => ({
    confirmOrder: vi.fn(),
    extendOrderReservation: vi.fn(),
    fetchReservationCeiling: (id: string) => fetchReservationCeiling(id),
    fetchReservationExtensionLimit: vi.fn(async () => null),
    releaseOrderReservation: vi.fn(),
}));
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: () => true, roleCode: null }),
}));

import { useReservationActions } from '../../composables/useReservationActions';

describe('useReservationActions ceiling', () => {
    it('reads the ceiling when the order id arrives, not while it is still empty', async () => {
        fetchReservationCeiling.mockResolvedValue({ terms: 'deferred', days: 14 });
        const id = ref('');
        const actions = useReservationActions({
            orderId: () => id.value,
            reservations: ref([]),
            defaultDays: () => 3,
            onChanged: () => undefined,
        });
        await nextTick();
        expect(fetchReservationCeiling).not.toHaveBeenCalled();
        expect(actions.ceiling.value).toBeNull();

        id.value = '16';
        await vi.waitFor(() =>
            expect(actions.ceiling.value).toEqual({ terms: 'deferred', days: 14 }),
        );
        expect(fetchReservationCeiling).toHaveBeenCalledWith('16');
    });
});
