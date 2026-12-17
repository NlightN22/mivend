<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { PrintTemplatePlaceholder } from '../../api/printTemplates';

defineProps<{ placeholders: PrintTemplatePlaceholder[] }>();
const { t, te } = useI18n();
const SYNTAX = { syntax: '{' + '{code}}', example: '{' + '{agreementNumber}}' };

const nameOf = (p: PrintTemplatePlaceholder): string =>
    te(`printTemplates.placeholders.names.${p.code}`)
        ? t(`printTemplates.placeholders.names.${p.code}`)
        : p.label;
const tag = (code: string): string => `{{${code}}}`;
const sourceOf = (source: string): string =>
    te(`printTemplates.placeholders.source.${source}`)
        ? t(`printTemplates.placeholders.source.${source}`)
        : source;
</script>

<template>
    <div class="placeholders">
        <h3 class="placeholders__title">{{ t('printTemplates.placeholders.title') }}</h3>
        <p class="placeholders__hint">
            {{ t('printTemplates.placeholders.syntax', SYNTAX) }}
        </p>
        <ul class="placeholders__list">
            <li v-for="p in placeholders" :key="p.code" class="placeholders__item">
                <code class="placeholders__code">{{ tag(p.code) }}</code>
                <span class="placeholders__label">{{ nameOf(p) }}</span>
                <span class="placeholders__source">
                    {{ sourceOf(p.source)
                    }}<template v-if="p.kind === 'rows'">
                        · {{ t('printTemplates.placeholders.rows') }}</template
                    >
                </span>
            </li>
        </ul>
        <p v-if="placeholders.some(p => p.kind === 'rows')" class="placeholders__hint">
            {{ t('printTemplates.placeholders.rowsHint') }}
        </p>
    </div>
</template>

<style scoped>
.placeholders__title {
    margin: 0 0 6px;
    font-size: 15px;
}

.placeholders__hint {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.placeholders__list {
    display: grid;
    gap: 6px;
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
}

.placeholders__item {
    display: grid;
    grid-template-columns: minmax(0, 14rem) minmax(0, 1fr) auto;
    gap: 4px 12px;
    align-items: baseline;
    font-size: 13px;
}

.placeholders__code {
    overflow-wrap: anywhere;
    font-size: 12px;
}

.placeholders__label {
    min-width: 0;
    overflow-wrap: anywhere;
}

.placeholders__source {
    color: var(--app-text-grey);
}

@media (max-width: 600px) {
    .placeholders__item {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
