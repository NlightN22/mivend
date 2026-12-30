// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import type { ContractView } from '../../api/contracts';
import ContractLegalPanel from '../../components/contracts/ContractLegalPanel.vue';

const contract = { signerName: 'A. Signer', signingChannel: 'paper' } as unknown as ContractView;
const mountPanel = (canManage: boolean): ReturnType<typeof mount> =>
    mount(ContractLegalPanel, {
        props: { contract, canManage, counterpartyEdoId: 'edo-7' },
        global: { plugins: [i18n] },
    });

describe('contract legal panel', () => {
    it('keeps the edit button on screen, disabled with the missing right named, without the right', async () => {
        await setLocale('en');
        const panel = mountPanel(false);
        const button = panel.get('[data-testid="contract-legal-edit"]');
        expect(button.attributes('disabled')).toBeDefined();
        expect(panel.get('[data-testid="contract-legal-no-right"]').text()).toContain(
            'managing contracts',
        );
        await button.trigger('click');
        expect(panel.emitted('edit')).toBeUndefined();
    });

    it('enables the button with the right and shows the translated channel', async () => {
        await setLocale('en');
        const panel = mountPanel(true);
        expect(
            panel.get('[data-testid="contract-legal-edit"]').attributes('disabled'),
        ).toBeUndefined();
        expect(panel.find('[data-testid="contract-legal-no-right"]').exists()).toBe(false);
        expect(panel.get('[data-testid="legal-signingChannel"]').text()).toContain('Paper');
    });

    it('shows the counterparty EDO id and opens its edit only with the right', async () => {
        await setLocale('en');
        const open = mountPanel(true);
        expect(open.get('[data-testid="legal-counterpartyEdoId"]').text()).toContain('edo-7');
        await open.get('[data-testid="contract-edo-edit"]').trigger('click');
        expect(open.emitted('edit-edo')).toHaveLength(1);
        const closed = mountPanel(false);
        expect(
            closed.get('[data-testid="contract-edo-edit"]').attributes('disabled'),
        ).toBeDefined();
    });
});
