import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { rebateErrorParts } from '../api/rebate';
import { sendRebateReview, type RebateReviewAction } from '../api/rebateReview';
import { toMinor } from '../utils/rebateDraft';

export function signedMinor(text: string): number | null {
    const clean = text.trim();
    const negative = clean.startsWith('-');
    const value = toMinor(negative ? clean.slice(1) : clean);
    if (value === null || value === 0) return null;
    return negative ? -value : value;
}

// An action is chosen, filled in and only then sent; a refusal reloads the card so the financier sees what changed.
export function useRebateReview(onChanged: () => void) {
    const { t, te } = useI18n();
    const pending = ref<RebateReviewAction | null>(null);
    const text = ref('');
    const amount = ref('');
    const rereadBase = ref(false);
    const busy = ref(false);
    const failure = ref('');

    function open(action: RebateReviewAction | null): void {
        pending.value = action;
        text.value = '';
        amount.value = '';
        rereadBase.value = false;
        failure.value = '';
    }

    function fail(code: string): void {
        const key = `rebatePages.review.errors.${code}`;
        failure.value = te(key) ? t(key) : t('rebatePages.review.errors.FAILED');
    }

    async function submit(uuid: string, revision: number): Promise<void> {
        const action = pending.value;
        if (!action || busy.value) return;
        const signed = action === 'adjust' ? signedMinor(amount.value) : 0;
        if (signed === null) return fail('AMOUNT_INVALID');
        if (action === 'adjust' && !text.value.trim()) return fail('COMMENT_REQUIRED');
        busy.value = true;
        failure.value = '';
        try {
            await sendRebateReview({
                action,
                uuid,
                revision,
                text: text.value,
                amount: signed,
                rereadBase: action === 'recalculate' && rereadBase.value,
            });
            pending.value = null;
            onChanged();
        } catch (e) {
            const code = rebateErrorParts(e)?.code;
            fail(code ?? 'FAILED');
            if (
                code === 'STALE' ||
                code === 'ALREADY_CONFIRMED' ||
                code === 'ON_APPROVAL' ||
                code === 'NOT_REJECTED'
            ) {
                pending.value = null;
                onChanged();
            }
            if (!code) console.warn('[commercial-terms] settlement review failed:', e);
        } finally {
            busy.value = false;
        }
    }

    return { pending, text, amount, rereadBase, busy, failure, open, submit };
}
