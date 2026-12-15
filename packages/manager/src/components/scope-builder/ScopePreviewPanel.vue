<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel } from '@mivend/ui-kit';
import type { ScopeEvaluation, ScopePreviewResult } from '../../api/scopeBuilder';
import { formatDateTime } from '../../i18n/format';
import type { DraftIssue } from '../../utils/scopeDraft';
import type { ScopeSubject } from '../../utils/scopeSlices';
import ScopeReasons from './ScopeReasons.vue';

const props = defineProps<{
    subject: ScopeSubject;
    preview: ScopePreviewResult | null;
    issue: DraftIssue | null;
    loading: boolean;
    countsOnly: boolean;
}>();
const emit = defineEmits<{ run: []; more: [] }>();
const { t, te } = useI18n();

const totalText = (result: ScopePreviewResult): string =>
    t(`scopeBuilder.total.${props.subject}`, {
        n: result.totalCapped ? `${result.cap}+` : String(result.total),
    });
const staleName = (key: string): string =>
    te(`settingsCommercial.slice.${key}`) ? t(`settingsCommercial.slice.${key}`) : key;
const hasMore = (result: ScopePreviewResult): boolean => result.sample.length < result.total;
const name = (member: ScopeEvaluation): string => member.label || `#${member.subjectId}`;
</script>

<template>
    <MvPanel :title="t('scopeBuilder.preview')">
        <div class="scope-preview">
            <div class="scope-preview__actions">
                <MvButton
                    native-type="button"
                    data-testid="scope-preview-run"
                    :disabled="!!issue"
                    :loading="loading"
                    @click="emit('run')"
                    >{{ t('scopeBuilder.runPreview') }}</MvButton
                >
                <span v-if="issue" class="scope-preview__hint">{{
                    t(`scopeBuilder.issue.${issue}`)
                }}</span>
            </div>
            <template v-if="preview">
                <p class="scope-preview__total" data-testid="scope-preview-total">
                    {{ totalText(preview) }}
                    <span class="scope-preview__date">{{
                        t('scopeBuilder.dataDate', { date: formatDateTime(preview.dataDate) })
                    }}</span>
                </p>
                <MvNotice v-if="preview.limited" variant="info" data-testid="scope-limited">
                    {{ t('scopeBuilder.limited') }}
                </MvNotice>
                <MvNotice v-if="preview.staleSlices.length" variant="warning">
                    {{
                        t('scopeBuilder.stale', {
                            names: preview.staleSlices.map(staleName).join(', '),
                        })
                    }}
                </MvNotice>
                <p v-if="countsOnly" class="scope-preview__hint" data-testid="scope-counts-only">
                    {{ t('scopeBuilder.countsOnly') }}
                </p>
                <ul v-else class="scope-preview__list">
                    <li v-for="member in preview.sample" :key="member.subjectId">
                        <details>
                            <summary>{{ name(member) }}</summary>
                            <ScopeReasons :criteria="member.criteria" />
                        </details>
                    </li>
                </ul>
                <div v-if="!countsOnly && hasMore(preview)">
                    <MvButton
                        variant="secondary"
                        size="sm"
                        native-type="button"
                        :loading="loading"
                        @click="emit('more')"
                        >{{ t('scopeBuilder.showMore') }}</MvButton
                    >
                </div>
            </template>
        </div>
    </MvPanel>
</template>

<style scoped>
.scope-preview {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}

.scope-preview__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
}

.scope-preview__hint,
.scope-preview__date {
    font-size: 13px;
    font-weight: 400;
    color: var(--app-text-grey);
}

.scope-preview__total {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
}

.scope-preview__date {
    display: block;
}

.scope-preview__list {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 14px;
}

.scope-preview__list li {
    padding: 4px 0;
    border-bottom: 1px solid var(--el-border-color);
}

.scope-preview__list summary {
    cursor: pointer;
    overflow-wrap: anywhere;
}
</style>
