import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vue', async importOriginal => ({
    ...(await importOriginal<typeof import('vue')>()),
    onMounted: (fn: () => void) => fn(),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({
        administrator: { id: '5', customFields: { departmentId: 'dept-own' } },
        hasPermission: () => false,
        fullName: 'Own Name',
    }),
}));
const departments = vi.fn();
const channels = vi.fn();
const create = vi.fn();
vi.mock('../../api/team', () => ({ fetchDepartments: () => departments() }));
vi.mock('../../api/salesChannels', () => ({ fetchSalesChannels: () => channels() }));
vi.mock('../../api/territories', () => ({
    createTerritory: (input: unknown) => create(input),
    isIsoDay: () => true,
}));

import { AdminApiError } from '../../api/client';
import { useCreateTerritory } from '../../composables/useCreateTerritory';

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
const refusal = (code: string): AdminApiError =>
    Object.assign(Object.create(AdminApiError.prototype) as AdminApiError, { code });

beforeEach(() => {
    departments.mockReset().mockResolvedValue([{ erpId: 'dept-own' }, { erpId: 'dept-b' }]);
    channels.mockReset().mockResolvedValue([{ id: '1' }, { id: '2' }]);
    create.mockReset();
});

describe('useCreateTerritory', () => {
    it('starts with the own department when the directory has it', async () => {
        const form = useCreateTerritory();
        await flush();
        expect(form.departmentErpId.value).toBe('dept-own');
    });

    it('starts empty when the own department is not listed', async () => {
        departments.mockResolvedValue([{ erpId: 'dept-b' }]);
        const form = useCreateTerritory();
        await flush();
        expect(form.departmentErpId.value).toBe('');
    });

    it.each([
        ['TERRITORY_CHANNEL_INACTIVE', '', 'dept-own', 2, 1],
        ['TERRITORY_UNKNOWN_DEPARTMENT', '1', '', 1, 2],
        ['FORBIDDEN', '1', 'dept-own', 1, 1],
    ])('after %s drops only the refused choice', async (code, channel, department, ch, dep) => {
        create.mockRejectedValue(refusal(code));
        const form = useCreateTerritory();
        await flush();
        form.name.value = 'North';
        form.channelId.value = '1';
        await form.submit();
        expect(form.channelId.value).toBe(channel);
        expect(form.departmentErpId.value).toBe(department);
        expect(channels).toHaveBeenCalledTimes(ch);
        expect(departments).toHaveBeenCalledTimes(dep);
    });

    it('starts with the head as the responsible person and follows the head until one is picked', async () => {
        const form = useCreateTerritory();
        await flush();
        expect(form.assigneeId.value).toBe('5');
        form.headId.value = '7';
        await flush();
        expect(form.assigneeId.value).toBe('7');
        form.assigneeId.value = '9';
        await flush();
        form.headId.value = '8';
        await flush();
        expect(form.assigneeId.value).toBe('9');
    });

    it('refuses to send without a responsible person and always sends one otherwise', async () => {
        create.mockResolvedValue('11');
        const form = useCreateTerritory();
        await flush();
        form.name.value = 'North';
        form.channelId.value = '1';
        form.assigneeId.value = '';
        await form.submit();
        expect(form.errors.value.assignee).toBe(true);
        expect(create).not.toHaveBeenCalled();
        form.assigneeId.value = '9';
        await form.submit();
        expect(create).toHaveBeenCalledWith(
            expect.objectContaining({ headAdministratorId: '5', assigneeAdministratorId: '9' }),
        );
    });

    it('lets only a holder of AssignTerritoryHead choose the head', async () => {
        expect(useCreateTerritory().canChooseHead.value).toBe(false);
    });
});
