<script setup lang="ts">
import { computed, toRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvCheckbox,
    MvFilterBuilder,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
} from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { withEntityOptions } from '../../api/entityFilters';
import { buildCustomersColumns } from '../customers/customersColumns';
import { useTerritoryFill } from '../../composables/useTerritoryFill';
import TerritoryFillSkipped from './TerritoryFillSkipped.vue';

const props = defineProps<{ territoryId: string; territoryType: string }>();
const emit = defineEmits<{ close: []; filled: [] }>();
const { t } = useI18n();
const fill = useTerritoryFill(toRef(props, 'territoryId'));
const columns = computed(() =>
    toFilterColumns(withEntityOptions(buildCustomersColumns({ managerFilter: true }))),
);

const isProduct = computed(() => props.territoryType === 'product');

watch([fill.conditions, fill.search, fill.myTeam], fill.reset);

async function confirm(): Promise<void> {
    const outcome = await fill.confirm();
    if (outcome === 'failed') return;
    emit('filled');
    if (outcome === 'done') emit('close');
}
</script>

<template>
    <MvModal
        :title="t('territories.fill.title')"
        :close-label="t('territories.closeDialog')"
        @close="emit('close')"
    >
        <form class="territory-fill" novalidate @submit.prevent="fill.runPreview">
            <p class="territory-fill__hint">
                {{ t(isProduct ? 'territories.fill.hintProduct' : 'territories.fill.hint') }}
            </p>
            <MvFormField :label="t('territories.add.search')">
                <MvInput
                    v-model="fill.search.value"
                    :placeholder="t('territories.add.searchPlaceholder')"
                />
            </MvFormField>
            <MvFilterBuilder v-model="fill.conditions.value" :columns="columns" />
            <MvCheckbox v-model="fill.myTeam.value" :label="t('territories.fill.myTeam')" />
            <div class="territory-fill__actions">
                <MvButton native-type="submit" :loading="fill.previewing.value">{{
                    t('territories.fill.preview')
                }}</MvButton>
            </div>
            <MvNotice v-if="fill.failed.value?.at === 'preview'" variant="warning">{{
                t(fill.failed.value.key)
            }}</MvNotice>

            <MvNotice v-if="fill.added.value !== null" variant="success">{{
                t('territories.fill.added', { n: fill.added.value })
            }}</MvNotice>

            <template v-if="fill.preview.value">
                <p class="territory-fill__summary">
                    {{
                        t(
                            isProduct
                                ? 'territories.fill.summaryProduct'
                                : 'territories.fill.summary',
                            {
                                addable: fill.preview.value.addableCount,
                                taken: fill.preview.value.takenCount,
                                skipped: fill.preview.value.conflictCount,
                            },
                        )
                    }}
                </p>
                <ul class="territory-fill__list">
                    <li
                        v-for="item in fill.preview.value.items"
                        :key="item.id"
                        :class="{
                            'territory-fill__taken': item.takenInChannel || item.productConflict,
                        }"
                    >
                        {{ item.name }}
                        <span class="territory-fill__number">{{ item.number }}</span>
                        <span v-if="item.takenInChannel">{{
                            t(isProduct ? 'territories.fill.takenHere' : 'territories.fill.taken')
                        }}</span>
                        <span v-else-if="item.productConflict">{{
                            t('territories.fill.skippedMark')
                        }}</span>
                    </li>
                </ul>
                <p
                    v-if="fill.preview.value.totalMatching > fill.preview.value.items.length"
                    class="territory-fill__summary"
                >
                    {{
                        t('territories.fill.more', {
                            n: fill.preview.value.totalMatching - fill.preview.value.items.length,
                        })
                    }}
                </p>
                <TerritoryFillSkipped
                    v-if="fill.preview.value.conflictCount > 0"
                    :conflicts="fill.preview.value.conflicts"
                    :total="fill.preview.value.conflictCount"
                />
                <MvNotice variant="info">{{ t('territories.effective.membersToday') }}</MvNotice>
                <MvNotice v-if="fill.remaining.value > 0" variant="info">{{
                    t('territories.fill.partial', {
                        max: fill.preview.value.fillCeiling,
                        rest: fill.remaining.value,
                    })
                }}</MvNotice>
                <MvNotice v-if="fill.failed.value?.at === 'confirm'" variant="warning">{{
                    t(fill.failed.value.key)
                }}</MvNotice>
                <div class="territory-fill__actions">
                    <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                        t(fill.added.value === null ? 'common.cancel' : 'territories.closeDialog')
                    }}</MvButton>
                    <MvButton
                        native-type="button"
                        :loading="fill.saving.value"
                        :disabled="fill.batch.value === 0"
                        @click="confirm"
                        >{{ t('territories.fill.confirm', { n: fill.batch.value }) }}</MvButton
                    >
                </div>
            </template>
        </form>
    </MvModal>
</template>

<style scoped>
.territory-fill {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.territory-fill__hint,
.territory-fill__summary {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.territory-fill__list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 240px;
    overflow-y: auto;
}

.territory-fill__number {
    color: var(--app-text-grey);
    font-size: 13px;
}

.territory-fill__taken {
    color: var(--app-text-grey);
}

.territory-fill__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
