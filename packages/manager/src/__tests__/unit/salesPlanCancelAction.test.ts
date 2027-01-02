// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { ref } from 'vue';

vi.mock('vue-i18n', async importOriginal => ({
    ...(await importOriginal<typeof import('vue-i18n')>()),
    useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('@mivend/ui-kit', () => {
    const slot = { template: '<span><slot /></span>' };
    return {
        MvButton: {
            props: ['disabled'],
            template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
        },
        MvFormField: slot,
        MvModal: slot,
        MvNotice: slot,
    };
});

import SalesPlanCancelAction from '../../components/sales-plans/SalesPlanCancelAction.vue';

function action(state: {
    canCancel: boolean;
    blockedReason: string | null;
    periodEnded: boolean;
}): ReturnType<typeof mount> {
    const cancellation = {
        state: ref(state),
        sendFailed: ref(false),
        sendErrorCode: ref(null),
        sending: ref(false),
        request: vi.fn(),
    };
    return mount(SalesPlanCancelAction, { props: { cancellation: cancellation as never } });
}

describe('SalesPlanCancelAction', () => {
    it('warns about a past plan in the confirm dialog of the director', async () => {
        const w = action({ canCancel: true, blockedReason: null, periodEnded: true });
        await w.find('button').trigger('click');
        expect(w.text()).toContain('salesPlans.cancellation.endedWarning');
    });

    it('shows no past-plan warning for a running plan', async () => {
        const w = action({ canCancel: true, blockedReason: null, periodEnded: false });
        await w.find('button').trigger('click');
        expect(w.text()).not.toContain('salesPlans.cancellation.endedWarning');
    });

    it('keeps the control disabled for an ended plan the caller may not cancel', () => {
        const w = action({
            canCancel: false,
            blockedReason: 'PLAN_CANCEL_ENDED_DIRECTOR_ONLY',
            periodEnded: true,
        });
        expect(w.find('button').attributes('disabled')).toBeDefined();
    });

    it('shows no control to a caller who could not ask at all', () => {
        const w = action({ canCancel: false, blockedReason: null, periodEnded: true });
        expect(w.find('button').exists()).toBe(false);
    });
});
