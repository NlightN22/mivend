import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { createSalesChannel, renameSalesChannel, type SalesChannel } from '../api/salesChannels';

export const CHANNEL_NAME_MAX = 100;

export interface SalesChannelForm {
    name: Ref<string>;
    error: ComputedRef<'nameRequired' | null>;
    submitting: Ref<boolean>;
    failed: Ref<boolean>;
    submit: () => Promise<boolean>;
}

// Create when no channel is given, rename otherwise; resolves true when the server accepted it.
export function useSalesChannelForm(channel: SalesChannel | null): SalesChannelForm {
    const name = ref(channel?.name ?? '');
    const attempted = ref(false);
    const submitting = ref(false);
    const failed = ref(false);
    const error = computed(() =>
        attempted.value && name.value.trim() === '' ? ('nameRequired' as const) : null,
    );

    async function submit(): Promise<boolean> {
        attempted.value = true;
        failed.value = false;
        if (name.value.trim() === '') return false;
        submitting.value = true;
        try {
            if (channel) await renameSalesChannel(channel.id, name.value.trim());
            else await createSalesChannel(name.value.trim());
            return true;
        } catch (e) {
            console.warn('[sales-channels] could not save the channel:', e);
            failed.value = true;
            return false;
        } finally {
            submitting.value = false;
        }
    }

    return { name, error, submitting, failed, submit };
}
