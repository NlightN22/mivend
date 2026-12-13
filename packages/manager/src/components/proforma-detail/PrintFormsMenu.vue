<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { IconPrinter } from '@tabler/icons-vue';
import { MvActionMenu } from '@mivend/ui-kit';
import { printFormHref, printFormItems, type PrintFormInfo } from '../../api/printForms';

const props = defineProps<{ forms: PrintFormInfo[] }>();
const { t } = useI18n();

const items = computed(() =>
    printFormItems(props.forms, code => t(`printForms.forms.${code}`), t('printForms.preparing')),
);

function onSelect(code: string): void {
    const href = printFormHref(props.forms, code);
    if (href) window.open(href, '_blank', 'noopener');
}
</script>

<template>
    <MvActionMenu
        :items="items"
        :label="t('printForms.label')"
        data-testid="print-forms-menu"
        @select="onSelect"
    >
        <IconPrinter :size="16" />
        <span class="print-forms__label">{{ t('printForms.label') }}</span>
    </MvActionMenu>
</template>

<style scoped>
:deep(.mv-action-menu__trigger) {
    color: var(--el-text-color-primary);
    font-weight: 500;
}

.print-forms__label {
    margin-left: 6px;
}
</style>
