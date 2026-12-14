<script setup lang="ts">
import { useI18n } from 'vue-i18n';

defineProps<{ lines: Array<{ label: string; value: string }> }>();
const { t } = useI18n();
</script>

<template>
    <section class="terms-summary" data-testid="terms-summary">
        <h3>{{ t('documentTemplates.summary.title') }}</h3>
        <dl>
            <template v-for="line in lines" :key="line.label">
                <dt>{{ line.label }}</dt>
                <dd>{{ line.value || '—' }}</dd>
            </template>
        </dl>
    </section>
</template>

<style scoped>
.terms-summary {
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    padding: 12px 14px;
}

.terms-summary h3 {
    margin: 0 0 8px;
    font-size: 14px;
}

.terms-summary dl {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 4px 12px;
    margin: 0;
    font-size: 13px;
}

.terms-summary dt {
    color: var(--app-text-grey);
}

.terms-summary dd {
    margin: 0;
    overflow-wrap: anywhere;
}

@media (max-width: 640px) {
    .terms-summary dl {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
