// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminApiError } from '../../api/client';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ confirmContractFile: vi.fn() }));
const gate = vi.hoisted(() => ({ allowed: true }));
vi.mock('../../composables/usePermissionGate', () => ({
    usePermissionGate: () => ({
        allowed: {
            get value() {
                return gate.allowed;
            },
        },
        reason: { value: 'You have no right for managing contract files.' },
    }),
}));
vi.mock('../../api/contractFiles', () => ({
    CONTRACT_FILE_ORIGINS: ['own-form', 'client-form'],
    confirmContractFile: api.confirmContractFile,
}));

import ContractFileConfirmation from '../../components/customers/ContractFileConfirmation.vue';

const file = (over: object = {}): never =>
    ({
        uuid: 'f-1',
        kind: 'scan',
        sha256: 'ab'.repeat(32),
        origin: null,
        signedOn: null,
        confirmedAt: null,
        confirmedBy: null,
        ...over,
    }) as never;

const mountIt = (f: never, allowed = true): ReturnType<typeof mount> => {
    gate.allowed = allowed;
    return mount(ContractFileConfirmation, { props: { file: f }, global: { plugins: [i18n] } });
};

describe('ContractFileConfirmation', () => {
    beforeEach(async () => {
        api.confirmContractFile.mockReset().mockResolvedValue(undefined);
        vi.stubGlobal(
            'matchMedia',
            vi.fn(() => ({
                matches: false,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            })),
        );
        await setLocale('en');
    });

    it('shows an unconfirmed scan with a confirm action and the short fingerprint', () => {
        const wrapper = mountIt(file());
        expect(wrapper.text()).toContain('Signature not confirmed');
        expect(wrapper.text()).toContain('Confirm signature');
        expect(wrapper.text()).toContain('abababababab');
    });

    it('shows the confirmation and offers a correction for a confirmed scan', () => {
        const wrapper = mountIt(
            file({
                confirmedAt: '2026-12-02T10:00:00Z',
                origin: 'client-form',
                signedOn: '2026-12-01',
                confirmedBy: 'Ann',
            }),
        );
        expect(wrapper.text()).toContain('Signature confirmed');
        expect(wrapper.text()).toContain('Client form');
        expect(wrapper.text()).toContain('01/12/2026');
        expect(wrapper.text()).toContain('Correct');
        expect(wrapper.text()).not.toContain('Confirm signature');
    });

    it('shows the action disabled with the reason, never hidden, without the manage right', () => {
        const wrapper = mountIt(file(), false);
        const blocked = wrapper.find('[data-testid="permission-blocked"]');
        expect(blocked.exists()).toBe(true);
        expect(blocked.text()).toContain('Confirm signature');
        expect(blocked.attributes('title')).toContain('managing contract files');
    });

    it('uses the correction call for a confirmed file and the first call otherwise', async () => {
        const first = mountIt(file());
        await first.find('button').trigger('click');
        await first.find('input').setValue('01.12.2026');
        const save = first.findAll('button').find(b => b.text() === 'Save');
        await save?.trigger('click');
        await flushPromises();
        expect(api.confirmContractFile).toHaveBeenCalledWith(
            'f-1',
            'client-form',
            '2026-12-01',
            false,
        );
        expect(first.emitted('changed')).toHaveLength(1);

        api.confirmContractFile.mockClear();
        const fixed = mountIt(
            file({
                confirmedAt: '2026-12-02T10:00:00Z',
                origin: 'own-form',
                signedOn: '2026-12-01',
            }),
        );
        await fixed.find('button').trigger('click');
        await fixed
            .findAll('button')
            .find(b => b.text() === 'Save')
            ?.trigger('click');
        await flushPromises();
        expect(api.confirmContractFile).toHaveBeenCalledWith('f-1', 'own-form', '2026-12-01', true);
    });

    it('translates a refusal of the server and keeps the form open', async () => {
        api.confirmContractFile.mockRejectedValue(
            new AdminApiError('x', { code: 'CONTRACT_FILE_INVALID_SIGNED_ON' }),
        );
        const wrapper = mountIt(file());
        await wrapper.find('button').trigger('click');
        await wrapper.find('input').setValue('01.12.2026');
        await wrapper
            .findAll('button')
            .find(b => b.text() === 'Save')
            ?.trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain('valid signing date');
        expect(wrapper.emitted('changed')).toBeUndefined();
    });
});
