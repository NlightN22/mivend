<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { setTerritoryHead } from '../../api/territories';
import { useHeadCandidates } from '../../composables/useHeadCandidates';
import { territoryErrorKey } from '../../composables/territoryErrors';

const props = defineProps<{ territoryId: string; current: string }>();
const emit = defineEmits<{ close: []; changed: [] }>();
const { t } = useI18n();
const options = useHeadCandidates();
const administratorId = ref(props.current);
const saving = ref(false);
const failure = ref('');

async function submit(): Promise<void> {
    if (!administratorId.value || administratorId.value === props.current) return emit('close');
    saving.value = true;
    failure.value = '';
    try {
        await setTerritoryHead(props.territoryId, administratorId.value);
        emit('changed');
    } catch (e) {
        console.warn('[territories] could not change the head:', e);
        failure.value = territoryErrorKey(e, 'territories.head.failed');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :title="t('territories.head.title')"
        :close-label="t('territories.closeDialog')"
        @close="emit('close')"
    >
        <form class="territory-head-dialog" novalidate @submit.prevent="submit">
            <p>{{ t('territories.head.hint') }}</p>
            <MvFormField :label="t('territories.list.columns.head')">
                <MvSelect v-model="administratorId" :options="options" />
            </MvFormField>
            <MvNotice v-if="failure" variant="warning">{{ t(failure) }}</MvNotice>
            <div class="territory-head-dialog__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="saving">{{
                    t('territories.head.confirm')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.territory-head-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px 20px 20px;
}

.territory-head-dialog__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
