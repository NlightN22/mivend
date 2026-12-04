<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvModal, MvNotice } from '@mivend/ui-kit';
import { closeTerritory, deleteTerritory } from '../../api/territories';
import { territoryErrorKey } from '../../composables/territoryErrors';

const props = defineProps<{ territoryId: string; mode: 'close' | 'delete' }>();
const emit = defineEmits<{ cancel: []; done: [] }>();
const { t } = useI18n();
const saving = ref(false);
const failure = ref('');

async function confirm(): Promise<void> {
    saving.value = true;
    failure.value = '';
    try {
        await (props.mode === 'close' ? closeTerritory : deleteTerritory)(props.territoryId);
        emit('done');
    } catch (e) {
        console.warn(`[territories] could not ${props.mode} the territory:`, e);
        failure.value = territoryErrorKey(e, `territories.lifecycle.${props.mode}.failed`);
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
            <MvNotice v-if="failure" variant="warning">{{ t(failure) }}</MvNotice>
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
