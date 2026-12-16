import { onMounted, ref, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    loadOverlapPreview,
    overlapErrorCode,
    requestOverlapApproval,
    type OverlapMode,
    type OverlapTarget,
    type RebateOverlapPreview,
} from '../api/rebateOverlap';

export interface RebateOverlapRequestState {
    preview: Ref<RebateOverlapPreview | null>;
    mode: Ref<OverlapMode>;
    cap: Ref<string>;
    busy: Ref<boolean>;
    sent: Ref<boolean>;
    failure: Ref<string>;
    submit: () => Promise<void>;
}

// The set of overlapping rebates with its total payout, and the filing of the overlap approval with the chosen policy.
export function useRebateOverlapRequest(
    target: OverlapTarget,
    onDone: () => void,
): RebateOverlapRequestState {
    const { t, te } = useI18n();
    const preview = ref<RebateOverlapPreview | null>(null);
    const mode = ref<OverlapMode>('largest-benefit');
    const cap = ref('');
    const busy = ref(false);
    const sent = ref(false);
    const failure = ref('');

    const text = (error: unknown): string => {
        const code = overlapErrorCode(error);
        const key = `partners.rebate.overlap.errors.${code}`;
        return code && te(key) ? t(key) : t('partners.rebate.overlap.errors.FAILED');
    };

    onMounted(async () => {
        try {
            preview.value = await loadOverlapPreview(target);
            mode.value = preview.value.suggestedMode as OverlapMode;
        } catch (e) {
            failure.value = text(e);
        }
    });

    async function submit(): Promise<void> {
        if (!preview.value) return;
        busy.value = true;
        failure.value = '';
        const capPercent =
            mode.value !== 'cap' || cap.value.trim() === ''
                ? null
                : Number(cap.value.replace(',', '.'));
        try {
            const order = preview.value.documents.map(d => `${d.kind}:${d.uuid}`);
            await requestOverlapApproval(
                target,
                mode.value,
                Number.isFinite(capPercent) ? capPercent : null,
                mode.value === 'priority' ? order : [],
            );
            sent.value = true;
            onDone();
        } catch (e) {
            failure.value = text(e);
        } finally {
            busy.value = false;
        }
    }

    return { preview, mode, cap, busy, sent, failure, submit };
}
