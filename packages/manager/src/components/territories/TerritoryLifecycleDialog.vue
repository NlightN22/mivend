<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvModal, MvNotice } from '@mivend/ui-kit';
import { closeTerritory, deleteTerritory } from '../../api/territories';

const props = defineProps<{ territoryId: string; mode: 'close' | 'delete' }>();
const emit = defineEmits<{ cancel: []; done: [] }>();
const { t } = useI18n();
const saving = ref(false);
const failed = ref(false);

async function confirm(): Promise<void> {
    saving.value = true;
    failed.value = false;
    try {
        await (props.mode === 'close' ? closeTerritory : deleteTerritory)(props.territoryId);
        emit('done');
    } catch (e) {
        console.warn(`[territories] could not ${props.mode} the territory:`, e);
        failed.value = true;
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :title="t(`territories.lifecycle.${mode}.title`)"
        :close-label="t('territories.closeDialog')"
        @close="emit('cancel')"
    >
        <div class="territory-lifecycle">
            <p>{{ t(`territories.lifecycle.${mode}.hint`) }}</p>
            <MvNotice v-if="failed" variant="warning">{{
                t(`territories.lifecycle.${mode}.failed`)
            }}</MvNotice>
            <div class="territory-lifecycle__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('cancel')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="button" :loading="saving" @click="confirm">{{
                    t(`territories.lifecycle.${mode}.confirm`)
                }}</MvButton>
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.territory-lifecycle {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px 20px 20px;
}

.territory-lifecycle__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
