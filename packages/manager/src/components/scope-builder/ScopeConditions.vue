<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvPanel, MvSelect, MvSwitch } from '@mivend/ui-kit';
import type { SettingsScopeSlice } from '../../api/commercialSettings';
import { fitsSimple, type DraftGroup, type ScopeDraft } from '../../utils/scopeDraft';
import type { ScopeSubject } from '../../utils/scopeSlices';
import ScopeRows from './ScopeRows.vue';
import ScopeSimpleFields from './ScopeSimpleFields.vue';

const props = defineProps<{
    draft: ScopeDraft;
    subject: ScopeSubject;
    slices: SettingsScopeSlice[];
}>();
const emit = defineEmits<{ 'update:draft': [draft: ScopeDraft] }>();
const { t } = useI18n();

const wantsAdvanced = ref(false);
const simplePossible = computed(() => fitsSimple(props.draft, props.subject));
const advanced = computed(() => wantsAdvanced.value || !simplePossible.value);

const patch = (part: Partial<ScopeDraft>): void =>
    emit('update:draft', { ...props.draft, ...part });
const setCoverage = (coverage: 'all' | 'conditions', on: boolean): void =>
    patch({ coverage: on ? coverage : '' });
const operators = computed(() => [
    { value: 'AND', label: t('scopeBuilder.and') },
    { value: 'OR', label: t('scopeBuilder.or') },
]);
const setGroup = (index: number, group: DraftGroup): void =>
    patch({ groups: props.draft.groups.map((g, i) => (i === index ? group : g)) });
const addGroup = (): void =>
    patch({ groups: [...props.draft.groups, { operator: 'OR', rows: [] }] });
const removeGroup = (index: number): void =>
    patch({ groups: props.draft.groups.filter((_, i) => i !== index) });
</script>

<template>
    <div class="scope-conditions">
        <MvPanel :title="t(`scopeBuilder.coverageTitle.${subject}`)">
            <div class="scope-conditions__coverage">
                <MvCheckbox
                    data-testid="scope-all"
                    :model-value="draft.coverage === 'all'"
                    :label="t(`scopeBuilder.all.${subject}`)"
                    @update:model-value="setCoverage('all', $event)"
                />
                <MvCheckbox
                    data-testid="scope-by-conditions"
                    :model-value="draft.coverage === 'conditions'"
                    :label="t('scopeBuilder.byConditions')"
                    @update:model-value="setCoverage('conditions', $event)"
                />
            </div>
        </MvPanel>

        <MvSwitch
            v-if="draft.coverage"
            :model-value="advanced"
            :disabled="!simplePossible"
            :label="t('scopeBuilder.advanced')"
            @update:model-value="wantsAdvanced = $event"
        />

        <MvPanel v-if="draft.coverage === 'conditions'" :title="t('scopeBuilder.include')">
            <ScopeSimpleFields
                v-if="!advanced"
                :rows="draft.rows"
                :subject="subject"
                :slices="slices"
                @update:rows="patch({ rows: $event })"
            />
            <div v-else class="scope-conditions__stack">
                <MvSelect
                    class="scope-conditions__join"
                    :model-value="draft.operator"
                    :options="operators"
                    @update:model-value="patch({ operator: $event as 'AND' | 'OR' })"
                />
                <ScopeRows
                    :rows="draft.rows"
                    :slices="slices"
                    :add-label="t('scopeBuilder.addCondition')"
                    @update:rows="patch({ rows: $event })"
                />
                <section
                    v-for="(group, index) in draft.groups"
                    :key="index"
                    class="scope-conditions__group"
                >
                    <div class="scope-conditions__group-head">
                        <strong>{{ t('scopeBuilder.group', { n: index + 1 }) }}</strong>
                        <MvSelect
                            class="scope-conditions__join"
                            :model-value="group.operator"
                            :options="operators"
                            @update:model-value="
                                setGroup(index, { ...group, operator: $event as 'AND' | 'OR' })
                            "
                        />
                        <MvButton
                            variant="secondary"
                            size="sm"
                            native-type="button"
                            @click="removeGroup(index)"
                            >{{ t('scopeBuilder.removeGroup') }}</MvButton
                        >
                    </div>
                    <ScopeRows
                        :rows="group.rows"
                        :slices="slices"
                        :add-label="t('scopeBuilder.addCondition')"
                        @update:rows="setGroup(index, { ...group, rows: $event })"
                    />
                </section>
                <div>
                    <MvButton
                        variant="secondary"
                        size="sm"
                        native-type="button"
                        @click="addGroup"
                        >{{ t('scopeBuilder.addGroup') }}</MvButton
                    >
                </div>
            </div>
        </MvPanel>

        <MvPanel v-if="draft.coverage" :title="t('scopeBuilder.exclude')">
            <p class="scope-conditions__hint">{{ t('scopeBuilder.excludeHint') }}</p>
            <ScopeSimpleFields
                v-if="!advanced"
                :rows="draft.exclusions"
                :subject="subject"
                :slices="slices"
                @update:rows="patch({ exclusions: $event })"
            />
            <ScopeRows
                v-else
                :rows="draft.exclusions"
                :slices="slices"
                :add-label="t('scopeBuilder.addExclusion')"
                @update:rows="patch({ exclusions: $event })"
            />
        </MvPanel>
    </div>
</template>

<style scoped>
.scope-conditions,
.scope-conditions__stack {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
}

.scope-conditions__coverage {
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
}

.scope-conditions__join {
    max-width: 320px;
}

.scope-conditions__group {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-inline-start: 14px;
    border-inline-start: 3px solid var(--el-border-color);
}

.scope-conditions__group-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
}

.scope-conditions__hint {
    margin: 0 0 10px;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
