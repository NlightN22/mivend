<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatDecimal } from '../../contracts/contractFormat';
import type { PartnerCreditPreviewView } from '../../../api/partnerCreditChange';

defineProps<{ preview: PartnerCreditPreviewView; currency: string | null }>();
const { t } = useI18n();
</script>

<template>
    <div class="credit-levels" data-testid="partner-credit-levels">
        <h3 class="credit-levels__title">{{ t('partners.credit.change.lines.levelsTitle') }}</h3>
        <ul class="credit-levels__list">
            <li v-for="line in preview.lines" :key="`${line.kind}-${line.subjectId}`">
                <span class="credit-levels__kind">{{
                    t(`partners.credit.change.lines.kind.${line.kind}`)
                }}</span>
                {{ line.number }} {{ line.name }}:
                {{ formatDecimal(line.currentAmount, currency) }} →
                {{ formatDecimal(line.requestedAmount, currency) }},
                {{ t('partners.credit.days', { n: line.currentTermDays }) }} →
                {{ t('partners.credit.days', { n: line.requestedTermDays }) }}
            </li>
        </ul>
    </div>
</template>

<style scoped>
.credit-levels__title {
    margin: 0 0 6px;
    font-size: 15px;
}

.credit-levels__list {
    margin: 0;
    padding-inline-start: 18px;
    font-size: 13px;
    overflow-wrap: anywhere;
}

.credit-levels__kind {
    color: var(--el-text-color-secondary);
}
</style>
