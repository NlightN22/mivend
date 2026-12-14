<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvInDevelopment, MvNotice, MvPagination, MvPanel } from '@mivend/ui-kit';
import { usePartnerCounterparties } from '../../composables/usePartnerCounterparties';
import { counterpartyCardPath } from '../../utils/counterpartyCard';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const state = usePartnerCounterparties(toRef(props, 'partnerId'));
</script>

<template>
    <MvPanel data-testid="partner-cp-finance">
        <div class="cp-finance__head">
            <h2 class="cp-finance__title">
                {{ t('partners.view.finance.counterparties.title', { n: state.totalItems.value }) }}
            </h2>
            <MvInDevelopment :badge="t('common.inDevelopment')" placeholder="" />
        </div>
        <MvNotice v-if="state.error.value" variant="warning">{{ t(state.error.value) }}</MvNotice>
        <p v-if="!state.loading.value && !state.items.value.length" class="cp-finance__muted">
            {{ t('partners.view.finance.counterparties.empty') }}
        </p>
        <div v-else class="cp-finance__table">
            <div class="cp-finance__row cp-finance__row--head" aria-hidden="true">
                <span>{{ t('partners.view.structure.columns.counterparty') }}</span>
                <span>{{ t('partners.view.finance.counterparties.balance') }}</span>
                <span>{{ t('partners.view.finance.counterparties.limit') }}</span>
                <span>{{ t('partners.view.finance.counterparties.used') }}</span>
                <span>{{ t('partners.view.finance.counterparties.debt') }}</span>
            </div>
            <div v-for="c in state.items.value" :key="c.counterpartyId" class="cp-finance__row">
                <span>
                    <RouterLink
                        :to="counterpartyCardPath(c.counterpartyId, partnerId)"
                        class="cp-finance__name"
                        >{{ c.name }}</RouterLink
                    >
                    <span class="cp-finance__muted"> {{ c.inn || '—' }}</span>
                </span>
                <span class="cp-finance__muted">—</span>
                <span class="cp-finance__muted">—</span>
                <span class="cp-finance__muted">—</span>
                <span class="cp-finance__muted">—</span>
            </div>
        </div>
        <MvPagination
            v-if="state.totalItems.value > state.pageSize"
            v-model:page="state.page.value"
            :page-size="state.pageSize"
            :total="state.totalItems.value"
        />
    </MvPanel>
</template>

<style scoped>
.cp-finance__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-bottom: 12px;
}

.cp-finance__title {
    margin: 0;
    font-size: 18px;
}

.cp-finance__row {
    display: grid;
    grid-template-columns: minmax(180px, 2fr) repeat(4, minmax(0, 1fr));
    gap: 8px 12px;
    padding: 10px 0;
    border-bottom: 1px solid var(--app-border);
}

.cp-finance__row--head {
    padding-top: 0;
    padding-bottom: 6px;
    color: var(--app-text-grey);
    font-size: 13px;
    font-weight: 600;
}

.cp-finance__name {
    font-weight: 600;
    color: var(--el-color-primary);
    text-decoration: none;
}

.cp-finance__muted {
    color: var(--app-text-grey);
    font-size: 13px;
}

@media (max-width: 800px) {
    .cp-finance__row--head {
        display: none;
    }

    .cp-finance__row {
        grid-template-columns: 1fr 1fr;
    }
}
</style>
