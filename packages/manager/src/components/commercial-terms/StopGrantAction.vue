<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice, MvTextarea } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';

// Early stop of an approved grant: shows the stop once done, otherwise the button for whoever may stop it.
const props = defineProps<{
    stoppedAt: string | null;
    stoppedByName: string | null;
    stopReason: string | null;
    allowed: boolean;
    stop: (reason: string) => Promise<void>;
}>();

const { t } = useI18n();
const open = ref(false);
const reason = ref('');
const busy = ref(false);
const missing = ref(false);
const failed = ref(false);

function show(): void {
    reason.value = '';
    missing.value = false;
    failed.value = false;
    open.value = true;
}

async function submit(): Promise<void> {
    missing.value = !reason.value.trim();
    if (missing.value || busy.value) return;
    busy.value = true;
    failed.value = false;
    try {
        await props.stop(reason.value.trim());
        open.value = false;
    } catch (e) {
        console.error('[StopGrantAction]', e);
        failed.value = true;
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <MvNotice v-if="stoppedAt" variant="warning" data-testid="grant-stopped">
        <div class="stop-grant__text">
            <strong>{{
                t('commercialTerms.stop.stopped', { date: formatDate(stoppedAt) })
            }}</strong>
            <span v-if="stoppedByName">{{
                t('commercialTerms.stop.by', { name: stoppedByName })
            }}</span>
            <span v-if="stopReason">{{
                t('commercialTerms.stop.because', { reason: stopReason })
            }}</span>
        </div>
    </MvNotice>
    <div v-else-if="allowed">
        <MvButton variant="secondary" data-testid="grant-stop" @click="show">{{
            t('commercialTerms.stop.button')
        }}</MvButton>
        <MvModal
            v-if="open"
            :title="t('commercialTerms.stop.title')"
            :close-label="t('commercialTerms.stop.close')"
            @close="open = false"
        >
            <form class="stop-grant__form" novalidate @submit.prevent="submit">
                <p>{{ t('commercialTerms.stop.hint') }}</p>
                <MvFormField
                    :label="t('commercialTerms.stop.reason')"
                    :error="missing ? t('commercialTerms.stop.reasonRequired') : undefined"
                >
                    <MvTextarea v-model="reason" :maxlength="500" :error="missing" />
                </MvFormField>
                <MvNotice v-if="failed" variant="error">{{
                    t('commercialTerms.stop.failed')
                }}</MvNotice>
                <div class="stop-grant__actions">
                    <MvButton variant="secondary" native-type="button" @click="open = false">{{
                        t('commercialTerms.stop.cancel')
                    }}</MvButton>
                    <MvButton variant="danger" native-type="submit" :loading="busy">{{
                        t('commercialTerms.stop.confirm')
                    }}</MvButton>
                </div>
            </form>
        </MvModal>
    </div>
</template>

<style scoped>
.stop-grant__text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow-wrap: anywhere;
}

.stop-grant__form {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.stop-grant__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 10px;
}
</style>
