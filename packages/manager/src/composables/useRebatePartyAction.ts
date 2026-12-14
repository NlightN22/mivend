import { ref, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { rebateErrorParts } from '../api/rebate';

// Runs one change of a rebate party and keeps the refusal in the reader's language.
export function useRebatePartyAction(): {
    busy: Ref<boolean>;
    failure: Ref<string>;
    run: (work: () => Promise<void>) => Promise<void>;
} {
    const { t, te } = useI18n();
    const busy = ref(false);
    const failure = ref('');

    async function run(work: () => Promise<void>): Promise<void> {
        busy.value = true;
        failure.value = '';
        try {
            await work();
        } catch (e) {
            const key = `rebateParties.errors.${rebateErrorParts(e)?.code}`;
            failure.value = t(te(key) ? key : 'rebateParties.errors.FAILED');
            console.warn('[commercial-terms] rebate party change failed:', e);
        } finally {
            busy.value = false;
        }
    }

    return { busy, failure, run };
}
