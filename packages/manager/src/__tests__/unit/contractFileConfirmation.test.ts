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
        expect(api.confirmContractFile).toHaveBeenCalledWith(
            'f-1',
            'own-form',
            '2026-12-01',
            true,
            false,
        );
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

describe('the code read from the scan (#548 B1)', () => {
    beforeEach(() => {
        vi.stubGlobal(
            'matchMedia',
            vi.fn(() => ({
                matches: false,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            })),
        );
    });

    const verified = (status: string, over: object = {}): never =>
        file({
            verificationStatus: status,
            verificationFacts: {
                pages: 2,
                issuedPages: 3,
                documentNumber: '0700000042',
                failed: [],
            },
            mismatchAcknowledged: false,
            ...over,
        });

    it('shows the result in words, the found document and that the signature is not checked', async () => {
        await setLocale('en');
        const wrapper = mountIt(verified('found'));
        const box = wrapper.find('[data-testid="file-verification"]');
        expect(box.text()).toContain('Document found');
        expect(box.text()).toContain('0700000042');
        expect(box.text()).toContain('The signature itself is not checked');
        expect(box.text()).not.toMatch(/matched|verified/i);
    });

    it('words each failed rule, never a raw code', async () => {
        await setLocale('ru');
        const wrapper = mountIt(
            verified('partial', {
                verificationFacts: {
                    pages: 2,
                    issuedPages: 3,
                    documentNumber: '7',
                    failed: ['page-count-differs', 'pages-without-code'],
                },
            }),
        );
        const text = wrapper.find('[data-testid="file-verification"]').text();
        expect(text).toContain('В скане 2 стр., в выданном документе 3.');
        expect(text).toContain('На некоторых страницах нет кода.');
        expect(text).toContain('Сама подпись не проверяется');
        expect(text).not.toContain('page-count-differs');
    });

    it('shows nothing for a file that is not read (other kinds)', async () => {
        await setLocale('en');
        const wrapper = mountIt(file());
        expect(wrapper.find('[data-testid="file-verification"]').exists()).toBe(false);
    });

    it('needs the tick before confirming a scan whose code names another document, and sends it', async () => {
        await setLocale('en');
        api.confirmContractFile.mockResolvedValue(undefined);
        const wrapper = mountIt(verified('mismatch'));
        await wrapper.find('button').trigger('click');
        await wrapper.find('input').setValue('01.12.2026');
        const save = (): ReturnType<typeof wrapper.find> =>
            wrapper.findAll('button').find(b => b.text() === 'Save')!;
        expect(wrapper.text()).toContain('I checked the document myself');
        expect(save().attributes('disabled')).toBeDefined();
        await wrapper
            .find('[data-testid="acknowledge-mismatch"] input, input[type="checkbox"]')
            .setValue(true);
        expect(save().attributes('disabled')).toBeUndefined();
        await save().trigger('click');
        await flushPromises();
        expect(api.confirmContractFile).toHaveBeenCalledWith(
            'f-1',
            'client-form',
            '2026-12-01',
            false,
            true,
        );
    });

    it('asks for no tick once it was given, and never for other results', async () => {
        await setLocale('en');
        for (const w of [
            mountIt(verified('mismatch', { mismatchAcknowledged: true })),
            mountIt(verified('found')),
            mountIt(verified('no-code')),
        ]) {
            await w.find('button').trigger('click');
            expect(w.find('[data-testid="acknowledge-mismatch"]').exists()).toBe(false);
        }
    });
});
