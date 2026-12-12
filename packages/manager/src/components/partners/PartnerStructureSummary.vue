<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvInDevelopment, MvPanel } from '@mivend/ui-kit';

defineProps<{ counterparties: number; users: string | null }>();
const { t } = useI18n();
</script>

<template>
    <MvPanel :title="t('partners.view.structure.summary.title')" data-testid="structure-summary">
        <dl class="structure-summary">
            <div>
                <dd>{{ counterparties }}</dd>
                <dt>{{ t('partners.view.structure.summary.counterparties') }}</dt>
            </div>
            <div v-if="users !== null" data-testid="structure-summary-users">
                <dd>{{ users }}</dd>
                <dt>{{ t('partners.view.structure.summary.users') }}</dt>
            </div>
            <div data-testid="structure-summary-contracts">
                <dd><MvInDevelopment :badge="t('common.inDevelopment')" /></dd>
                <dt>{{ t('partners.view.structure.summary.contracts') }}</dt>
            </div>
        </dl>
    </MvPanel>
</template>

<style scoped>
.structure-summary {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 12px;
    margin: 0;
}

.structure-summary dd {
    margin: 0;
    font-size: 22px;
    font-weight: 600;
}

.structure-summary dt {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
