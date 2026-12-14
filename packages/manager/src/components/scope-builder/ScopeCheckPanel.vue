<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import type { ScopeCheckResult } from '../../api/scopeBuilder';
import { searchFor } from '../../api/scopeValueSources';
import { formatDateTime } from '../../i18n/format';
import type { DraftIssue, ScopeValue } from '../../utils/scopeDraft';
import type { ScopeSubject } from '../../utils/scopeSlices';
import ScopeReasons from './ScopeReasons.vue';
import ScopeValuePicker from './ScopeValuePicker.vue';

// The parent keys this panel by subject, so the picker always searches the right directory.
const props = defineProps<{
    subject: ScopeSubject;
    result: ScopeCheckResult | null;
    issue: DraftIssue | null;
    loading: boolean;
}>();
const emit = defineEmits<{ run: [target: ScopeValue]; clear: [] }>();
const { t } = useI18n();

const search = searchFor(props.subject);
const target = ref<ScopeValue | null>(null);
// The picker adds to a list; the newest choice replaces the previous one.
function choose(values: ScopeValue[]): void {
    target.value = values[values.length - 1] ?? null;
    emit('clear');
}
const tone = (result: string): 'success' | 'warning' | 'danger' =>
    result === 'matched' ? 'success' : result === 'unknown' ? 'warning' : 'danger';
</script>

<template>
    <MvPanel :title="t(`scopeBuilder.checkTitle.${subject}`)">
        <div class="scope-check">
            <ScopeValuePicker
                v-if="search"
                :model-value="target ? [target] : []"
                :search="search"
                :placeholder="t(`scopeBuilder.search.${subject}`)"
                @update:model-value="choose"
            />
            <div>
                <MvButton
                    variant="secondary"
                    native-type="button"
                    data-testid="scope-check-run"
                    :disabled="!!issue || !target"
                    :loading="loading"
                    @click="target && emit('run', target)"
                    >{{ t('scopeBuilder.runCheck') }}</MvButton
                >
            </div>
            <template v-if="result">
                <div data-testid="scope-check-result">
                    <MvStatusBadge :variant="tone(result.result)">{{
                        t(`scopeBuilder.result.${result.result}`)
                    }}</MvStatusBadge>
                </div>
                <p class="scope-check__date">
                    {{ t('scopeBuilder.dataDate', { date: formatDateTime(result.dataDate) }) }}
                </p>
                <p v-if="result.limited" class="scope-check__date">
                    {{ t('scopeBuilder.limited') }}
                </p>
                <ScopeReasons :criteria="result.evaluation.criteria" />
            </template>
        </div>
    </MvPanel>
</template>

<style scoped>
.scope-check {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}

.scope-check__date {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
