// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import type { ContractView } from '../../api/contracts';
import ContractLegalPanel from '../../components/contracts/ContractLegalPanel.vue';

const contract = { signerName: 'A. Signer', signingChannel: 'paper' } as unknown as ContractView;
const mountPanel = (canManage: boolean): ReturnType<typeof mount> =>
    mount(ContractLegalPanel, {
        props: { contract, canManage },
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
});
