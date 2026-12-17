<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton } from '@mivend/ui-kit';

defineProps<{ html: string }>();
const { t } = useI18n();
const source = ref(false);
</script>

<template>
    <div class="print-preview">
        <div class="print-preview__tabs">
            <MvButton
                size="sm"
                :variant="source ? 'secondary' : 'primary'"
                @click="source = false"
                >{{ t('printTemplates.previewTab') }}</MvButton
            >
            <MvButton
                size="sm"
                :variant="source ? 'primary' : 'secondary'"
                @click="source = true"
                >{{ t('printTemplates.sourceTab') }}</MvButton
            >
        </div>
        <pre v-if="source" class="print-preview__source">{{ html }}</pre>
        <iframe
            v-else
            class="print-preview__frame"
            sandbox=""
            :srcdoc="html"
            :title="t('printTemplates.previewFrame')"
        />
    </div>
</template>

<style scoped>
.print-preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.print-preview__tabs {
    display: flex;
    gap: 6px;
}

.print-preview__frame,
.print-preview__source {
    width: 100%;
    height: 420px;
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
    background: var(--app-surface);
    box-sizing: border-box;
}

.print-preview__source {
    margin: 0;
    padding: 10px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: 12px;
    color: var(--el-text-color-primary);
}
</style>
