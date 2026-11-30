<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { setTerritoryHead } from '../../api/territories';
import { useManagerFilterOptions } from '../../composables/useManagerFilterOptions';

const props = defineProps<{ territoryId: string; current: string }>();
const emit = defineEmits<{ close: []; changed: [] }>();
const { t } = useI18n();
const managers = useManagerFilterOptions();
const options = computed(() => managers.value.map(o => ({ value: o.value, label: o.label })));
const administratorId = ref(props.current);
const saving = ref(false);
const failed = ref(false);

async function submit(): Promise<void> {
    if (!administratorId.value || administratorId.value === props.current) return emit('close');
    saving.value = true;
    failed.value = false;
    try {
        await setTerritoryHead(props.territoryId, administratorId.value);
        emit('changed');
    } catch (e) {
        console.warn('[territories] could not change the head:', e);
        failed.value = true;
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
            <MvNotice v-if="failed" variant="warning">{{ t('territories.head.failed') }}</MvNotice>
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
