<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvErrorState, MvNotice, MvSkeleton } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { rangeApi, type RangeSubject } from '../../api/rangeSubject';
import { draftFromRule } from '../../api/territoryProductRules';
import { splitBlocks } from '../../api/territoryRuleModel';
import { useRangeLabels } from '../../composables/useRangeLabels';
import { useTerritoryRangeEditor } from '../../composables/useTerritoryRangeEditor';
import TerritoryProductListDialog from './TerritoryProductListDialog.vue';
import TerritoryRangeActionBar from './TerritoryRangeActionBar.vue';
import TerritoryRangeResult from './TerritoryRangeResult.vue';
import TerritoryRuleBlock from './TerritoryRuleBlock.vue';
import TerritoryRuleSummary from './TerritoryRuleSummary.vue';

const props = defineProps<{ subject: RangeSubject; canEdit: boolean; canTransfer?: boolean }>();
const emit = defineEmits<{ transfer: []; saved: [] }>();
const { t } = useI18n();
const editor = useTerritoryRangeEditor(computed(() => props.subject));
const labels = useRangeLabels();
const viewing = ref(false);
const kind = computed(() => props.subject.kind);
const monthly = computed(() => kind.value === 'sliceSet');
const browsing = ref(false);
const savedProducts = rangeApi(props.subject).savedProducts;
async function save(): Promise<void> {
    if (await editor.save()) emit('saved');
}

const blocks = computed(() => splitBlocks(editor.drafts.value));
const numbers = computed(() =>
    Object.fromEntries(
        [...blocks.value.include, ...blocks.value.exclude].map((d, i) => [d.key, i]),
    ),
);

watch(editor.saved, rules => void labels.resolve(rules.map(draftFromRule)));
onMounted(async () => {
    await editor.load();
    await labels.resolve(editor.saved.value.map(draftFromRule));
});

async function startEdit(): Promise<void> {
    await editor.startEdit();
    await labels.resolve(editor.drafts.value);
}
</script>

<template>
    <MvErrorState
        v-if="editor.loadFailed.value"
        :title="t('territoryProduct.range.loadFailedTitle')"
        :message="t('territoryProduct.range.loadFailedMessage')"
        @retry="editor.load"
    />
    <MvSkeleton v-else-if="editor.loading.value && !editor.saved.value.length" />
    <div v-else-if="!editor.editing.value" class="range-tab">
        <p class="range-tab__hint">{{ t(`territoryProduct.range.hint.${kind}`) }}</p>
        <div class="range-tab__buttons">
            <MvButton v-if="canEdit" @click="startEdit">{{
                t(`territoryProduct.range.${monthly ? 'editSet' : 'edit'}`)
            }}</MvButton>
            <MvButton
                v-if="canEdit && canTransfer && editor.saved.value.length"
                variant="secondary"
                @click="emit('transfer')"
                >{{ t('territories.productTransfer.open') }}</MvButton
            >
            <MvButton
                v-if="savedProducts && editor.saved.value.length"
                variant="secondary"
                @click="browsing = true"
                >{{ t('territoryProduct.range.viewProducts') }}</MvButton
            >
        </div>
        <ul v-if="editor.saved.value.length" class="range-tab__rules">
            <TerritoryRuleSummary
                v-for="rule in editor.saved.value"
                :key="rule.id"
                :rule="rule"
                :labels="labels"
                :monthly="monthly"
            />
        </ul>
        <p v-else class="range-tab__hint">{{ t(`territoryProduct.range.noRules.${kind}`) }}</p>
        <MvNotice v-if="editor.saveError.value" variant="warning">{{
            editor.saveError.value
        }}</MvNotice>
        <TerritoryProductListDialog
            v-if="browsing && savedProducts"
            :title="t('territoryProduct.range.list.savedTitle')"
            :load="savedProducts"
            @close="browsing = false"
        />
    </div>
    <form v-else class="range-tab" novalidate @submit.prevent="save">
        <MvNotice v-if="editor.dateFixed.value" variant="info">{{
            t('territories.effective.nextPeriod', { date: formatDate(editor.validFrom.value) })
        }}</MvNotice>
        <TerritoryRangeResult
            :preview="editor.preview.value"
            :pending="editor.previewPending.value"
            :failed="editor.previewFailed.value"
            :gate="editor.gate.value"
            :kind="kind"
        />
        <TerritoryRuleBlock
            kind="include"
            :drafts="blocks.include"
            :numbers="numbers"
            :labels="labels"
            :valid-from="editor.validFrom.value"
            :monthly="monthly"
            @update="editor.update"
            @remove="editor.removeRule"
            @add="editor.addRule(false)"
        />
        <TerritoryRuleBlock
            kind="exclude"
            :drafts="blocks.exclude"
            :numbers="numbers"
            :labels="labels"
            :valid-from="editor.validFrom.value"
            :monthly="monthly"
            @update="editor.update"
            @remove="editor.removeRule"
            @add="editor.addRule(true)"
        />
        <MvNotice v-if="editor.clearsRange.value" variant="warning">
            <MvCheckbox
                v-model="editor.emptyConfirmed.value"
                :label="
                    t(`territoryProduct.range.${monthly ? 'confirmClearSet' : 'confirmClear'}`, {
                        day: editor.validFrom.value
                            ? formatDate(editor.validFrom.value)
                            : t('territoryProduct.range.today'),
                    })
                "
            />
        </MvNotice>
        <MvNotice v-if="editor.dateInvalid.value" variant="warning">{{
            t(monthly ? 'territoryProduct.range.monthInvalid' : 'territories.dateInvalid')
        }}</MvNotice>
        <MvNotice v-if="editor.saveError.value" variant="warning">
            {{ t('territoryProduct.range.saveFailed') }}
            <span class="range-tab__detail">{{ editor.saveError.value }}</span>
        </MvNotice>
        <p
            v-if="
                !editor.gate.value.allowed &&
                !['pending', 'limit', 'conflicts', 'tooManyRules'].includes(
                    editor.gate.value.reason,
                )
            "
            class="range-tab__hint"
        >
            {{ t(`territoryProduct.range.blocked.${editor.gate.value.reason}`) }}
        </p>
        <TerritoryRangeActionBar
            v-model:valid-from="editor.validFrom.value"
            :date-fixed="editor.dateFixed.value"
            :date-invalid="editor.dateInvalid.value"
            :saving="editor.saving.value"
            :monthly="monthly"
            :earliest-day="editor.earliestDay.value"
            :can-save="editor.gate.value.allowed"
            :can-view="!editor.dateInvalid.value && editor.drafts.value.length > 0"
            @view="viewing = true"
            @cancel="editor.cancel"
        />
        <TerritoryProductListDialog
            v-if="viewing"
            :load="editor.loadProducts"
            @close="viewing = false"
        />
    </form>
</template>

<style scoped>
.range-tab {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 960px;
}

.range-tab:has(.range-actions) {
    padding-bottom: 16px;
}

@media (max-width: 1180px) {
    .range-tab:has(.range-actions) {
        padding-bottom: calc(var(--mv-bottom-bar-height) + 16px);
    }
}

.range-tab__hint {
    margin: 0;
    color: var(--app-text-body2);
    font-size: 14px;
}

.range-tab__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.range-tab__rules {
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.range-tab__detail {
    display: block;
    font-size: 12px;
}
</style>
