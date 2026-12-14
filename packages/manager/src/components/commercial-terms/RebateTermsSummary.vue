<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel } from '@mivend/ui-kit';
import type { TermRow } from '../../utils/rebateTermsRows';

defineProps<{ rows: TermRow[]; busy: boolean }>();
const emit = defineEmits<{ confirm: []; back: [] }>();
const { t } = useI18n();
</script>

<template>
    <MvPanel :title="t('rebateTerms.summary.title')">
        <dl class="terms-summary" data-testid="rebate-terms-summary">
            <template v-for="row in rows" :key="row.term">
                <dt>{{ row.term }}</dt>
                <dd>{{ row.value }}</dd>
            </template>
        </dl>
        <div class="terms-summary__actions">
            <MvButton
                native-type="button"
                :loading="busy"
                data-testid="rebate-terms-confirm"
                @click="emit('confirm')"
                >{{ t('rebateTerms.summary.confirm') }}</MvButton
            >
            <MvButton
                native-type="button"
                variant="secondary"
                :disabled="busy"
                @click="emit('back')"
                >{{ t('rebateTerms.summary.back') }}</MvButton
            >
        </div>
    </MvPanel>
</template>

<style scoped>
.terms-summary {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 6px 16px;
    margin: 0 0 12px;
    font-size: 14px;
}

.terms-summary dt {
    color: var(--app-text-grey);
}

.terms-summary dd {
    margin: 0;
    overflow-wrap: anywhere;
}

.terms-summary__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

@media (max-width: 640px) {
    .terms-summary {
        grid-template-columns: minmax(0, 1fr);
        gap: 2px;
    }
}
</style>
