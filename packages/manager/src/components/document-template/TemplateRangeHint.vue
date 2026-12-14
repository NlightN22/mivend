<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { TemplateFieldState } from '../../utils/documentTemplate';

const props = defineProps<{ state: TemplateFieldState }>();
const { t } = useI18n();

const text = computed(() => {
    const { min, max, locked } = props.state;
    if (locked) return t('documentTemplates.locked');
    if (min !== null && max !== null) return t('documentTemplates.range', { min, max });
    if (min !== null) return t('documentTemplates.atLeast', { min });
    return max === null ? '' : t('documentTemplates.atMost', { max });
});
</script>

<template>
    <p v-if="text" class="template-hint">{{ text }}</p>
</template>

<style scoped>
.template-hint {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--app-text-grey);
}
</style>
