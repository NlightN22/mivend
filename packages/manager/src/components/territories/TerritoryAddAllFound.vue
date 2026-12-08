<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import type { TerritoryFillState } from '../../composables/useTerritoryFill';

const props = defineProps<{ fill: TerritoryFillState }>();
const emit = defineEmits<{ filled: [] }>();
const { t } = useI18n();

async function confirm(): Promise<void> {
    if ((await props.fill.confirm()) !== 'failed') emit('filled');
}
</script>

<template>
    <section class="territory-add-all">
        <MvButton
            variant="secondary"
            native-type="button"
            :loading="fill.previewing.value"
            @click="fill.runPreview"
            >{{ t('territories.add.addAll') }}</MvButton
        >
        <MvNotice v-if="fill.failed.value?.at === 'preview'" variant="warning">{{
            t(fill.failed.value.key)
        }}</MvNotice>
        <template v-if="fill.preview.value">
            <p class="territory-add-all__summary">
                {{
                    t('territories.fill.summary', {
                        addable: fill.preview.value.addableCount,
                        taken: fill.preview.value.takenCount,
                    })
                }}
            </p>
            <MvNotice v-if="fill.remaining.value > 0" variant="info">{{
                t('territories.fill.partial', {
                    max: fill.preview.value.fillCeiling,
                    rest: fill.remaining.value,
                })
            }}</MvNotice>
            <MvNotice v-if="fill.failed.value?.at === 'confirm'" variant="warning">{{
                t(fill.failed.value.key)
            }}</MvNotice>
            <MvButton
                native-type="button"
                :loading="fill.saving.value"
                :disabled="fill.batch.value === 0"
                @click="confirm"
                >{{ t('territories.fill.confirm', { n: fill.batch.value }) }}</MvButton
            >
        </template>
    </section>
</template>

<style scoped>
.territory-add-all {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
}

.territory-add-all__summary {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
