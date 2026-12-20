import { ref, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { rebateErrorParts } from '../api/rebate';
import { joinProgram } from '../api/rebateProgram';
import { checkPartnerProgram } from '../api/partnerRebateCard';
import { programErrorText } from '../utils/rebateProgramView';

// Check and join of one available program at a time; the answer of each program stays beside it.
export function useRebateProgramOffer(partnerUuid: Ref<string>, onJoined: () => void) {
    const { t, te } = useI18n();
    const verdicts = ref<Record<string, string>>({});
    const busy = ref<string | null>(null);
    const failure = ref('');

    async function run(programUuid: string, work: () => Promise<void>): Promise<void> {
        busy.value = programUuid;
        failure.value = '';
        try {
            await work();
        } catch (e) {
            const parts = rebateErrorParts(e);
            failure.value = programErrorText(t, te, {
                key: parts?.code ?? 'FAILED',
                issues: parts?.issues ?? [],
            });
            if (!parts) console.warn('[partners] rebate program action failed:', e);
        } finally {
            busy.value = null;
        }
    }

    const check = (programUuid: string): Promise<void> =>
        run(programUuid, async () => {
            const verdict = await checkPartnerProgram(programUuid, partnerUuid.value);
            verdicts.value = { ...verdicts.value, [programUuid]: verdict };
        });
    const join = (programUuid: string, extra: Parameters<typeof joinProgram>[2]): Promise<void> =>
        run(programUuid, async () => {
            await joinProgram(programUuid, partnerUuid.value, extra);
            onJoined();
        });

    return { verdicts, busy, failure, check, join };
}
