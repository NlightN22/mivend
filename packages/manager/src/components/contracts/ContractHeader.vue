<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import type { ContractView } from '../../api/contracts';
import GlossaryHint from '../GlossaryHint.vue';
import { canRenew, daysBetween } from '../../api/contractRules';
import type { CardPartner } from '../../utils/counterpartyCard';
import CounterpartyCrumbs from '../customers/CounterpartyCrumbs.vue';
import ContractStatusBadge from './ContractStatusBadge.vue';
import { formatTerm } from './contractFormat';

const props = defineProps<{
    contract: ContractView;
    counterpartyName: string;
    partner: CardPartner | null;
    organizationName: string;
    canManage: boolean;
    canRequestLimit: boolean;
}>();
defineEmits<{ edit: []; renew: []; limit: [] }>();
const { t } = useI18n();

const today = (): string => new Date().toLocaleDateString('sv-SE');
const remaining = computed(() => {
    const to = props.contract.validTo;
    if (!to || !props.contract.isActive) return null;
    return daysBetween(today(), to);
});
</script>

<template>
    <header class="contract-header">
        <CounterpartyCrumbs
            :partner="partner"
            :counterparty-id="contract.counterpartyId"
            :name="counterpartyName || contract.counterpartyId"
            tab="contracts"
        />
        <div class="contract-header__row">
            <div class="contract-header__title">
                <h1>
                    {{ t('contracts.title', { number: contract.number }) }}
                    <GlossaryHint term="contract" />
                </h1>
                <ContractStatusBadge :status="contract.status" />
            </div>
            <div v-if="canManage" class="contract-header__actions">
                <MvButton
                    v-if="canRenew(contract)"
                    data-testid="contract-renew"
                    @click="$emit('renew')"
                    >{{ t('contracts.card.renew') }}</MvButton
                >
                <MvButton
                    v-if="canRequestLimit && contract.isActive && !contract.awaitingErp"
                    variant="secondary"
                    data-testid="contract-limit"
                    @click="$emit('limit')"
                    >{{ t('contracts.card.requestLimit') }}</MvButton
                >
                <MvButton variant="secondary" data-testid="contract-edit" @click="$emit('edit')">{{
                    t('contracts.card.edit')
                }}</MvButton>
            </div>
        </div>
        <p class="contract-header__name">{{ contract.name || t('contracts.untitled') }}</p>
        <div class="contract-header__facts">
            <span>{{ organizationName }}</span>
            <span>{{ formatTerm(contract.validFrom, contract.validTo) }}</span>
            <span v-if="remaining !== null" class="contract-header__remaining">{{
                remaining >= 0
                    ? t('contracts.card.daysLeft', { count: remaining }, remaining)
                    : t('contracts.card.daysAgo', { count: -remaining }, -remaining)
            }}</span>
        </div>
        <MvNotice v-if="contract.awaitingErp" variant="warning">{{
            t('contracts.card.awaitingErp')
        }}</MvNotice>
    </header>
</template>

<style scoped>
.contract-header {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.contract-header__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.contract-header__title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

.contract-header__title h1 {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.contract-header__actions {
    display: flex;
    gap: 8px;
}

.contract-header__name {
    margin: 0;
    font-size: 16px;
}

.contract-header__facts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 20px;
    color: var(--el-text-color-secondary);
    font-size: 14px;
}

.contract-header__remaining {
    font-weight: 600;
}

@media (max-width: 800px) {
    .contract-header__title h1 {
        font-size: 22px;
    }
}
</style>
