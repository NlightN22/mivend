import { ref, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    publishRebate,
    rebateErrorParts,
    transitionRebate,
    type RebateTransition,
} from '../api/rebate';

// A move waits for a confirmation, then runs; the server's code is translated, anything else is a generic failure.
export function useRebateTransition(agreementUuid: Ref<string | null>, onChanged: () => void) {
    const { t, te } = useI18n();
    const pending = ref<RebateTransition | 'publish' | 'unpublish' | null>(null);
    const busy = ref(false);
    const failure = ref('');
    const overlap = ref(false);

    async function confirm(): Promise<void> {
        const uuid = agreementUuid.value;
        const move = pending.value;
        if (!uuid || !move) return;
        busy.value = true;
        failure.value = '';
        overlap.value = false;
        try {
            if (move === 'publish' || move === 'unpublish')
                await publishRebate(uuid, move === 'publish');
            else await transitionRebate(uuid, move);
            pending.value = null;
            onChanged();
        } catch (e) {
            const parts = rebateErrorParts(e);
            overlap.value = parts?.code === 'OVERLAP';
            if (overlap.value) pending.value = null;
            const key = parts ? `partners.rebate.errors.${parts.code}` : '';
            failure.value = te(key)
                ? t(key, { number: parts?.issues[0] ?? '' })
                : t('partners.rebate.errors.FAILED');
            if (!parts) console.warn('[commercial-terms] rebate move failed:', e);
        } finally {
            busy.value = false;
        }
    }

    return { pending, busy, failure, overlap, confirm };
}
