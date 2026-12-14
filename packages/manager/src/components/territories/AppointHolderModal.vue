<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { useAssigneeCandidates } from '../../composables/useAssigneeCandidates';
import type { AppointHolderState } from '../../composables/useAppointHolder';

const props = defineProps<{ state: AppointHolderState }>();
const { t } = useI18n();
const candidates = useAssigneeCandidates();
const options = computed(() => [
    { value: '', label: t('positions.appoint.placeholder') },
    ...candidates.value,
]);
</script>

<template>
    <MvModal
        v-if="props.state.target.value"
        :title="`${t('positions.appoint.title')}: ${props.state.target.value.name}`"
        :close-label="t('territories.closeDialog')"
        @close="props.state.close"
    >
        <form class="appoint__form" novalidate @submit.prevent="props.state.submit">
            <MvFormField
                :label="t('positions.appoint.person')"
                required
                :error="props.state.missing.value ? t('positions.appoint.required') : undefined"
            >
                <MvSelect v-model="props.state.administratorId.value" :options="options" />
            </MvFormField>
            <MvNotice variant="info">{{ t('territories.effective.assigneeToday') }}</MvNotice>
            <MvNotice v-if="props.state.error.value" variant="warning">{{
                t(props.state.error.value)
            }}</MvNotice>
            <div class="appoint__actions">
                <MvButton variant="secondary" native-type="button" @click="props.state.close">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="props.state.saving.value">{{
                    t('positions.appoint.save')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.appoint__form {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.appoint__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
