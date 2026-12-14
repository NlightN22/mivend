<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import type { PartnerRebateCard } from '../../api/partnerRebateCard';
import { isOpenAgreement } from '../../utils/partnerRebateCard';
import { rebateAgreementLink, rebateProgramLink } from '../../utils/relatedDocuments';
import PartnerRebateSettlements from './PartnerRebateSettlements.vue';

const props = defineProps<{ card: PartnerRebateCard }>();
const { t } = useI18n();
const shown = ref(false);
const ended = computed(() =>
    props.card.agreements.filter(a => !isOpenAgreement(a.agreement.status)),
);
const settlements = computed(() => props.card.settlements.map(r => r.settlement));
const sources = computed(() =>
    Object.fromEntries(
        props.card.settlements.map(r => [
            r.settlement.uuid,
            {
                kind: r.sourceKind,
                uuid: r.sourceUuid,
                number: r.sourceNumber,
                currency: r.currency,
            },
        ]),
    ),
);
const left = computed(() => props.card.programs.filter(p => p.participationStatus !== 'joined'));
</script>

<template>
    <div class="rebate-history">
        <MvButton
            variant="secondary"
            native-type="button"
            :aria-expanded="shown"
            data-testid="partner-rebate-history-toggle"
            @click="shown = !shown"
            >{{ t(`partners.rebate.history.${shown ? 'hide' : 'show'}`) }}</MvButton
        >
        <div v-if="shown" data-testid="partner-rebate-history">
            <template v-if="ended.length">
                <h4 class="rebate-history__sub">{{ t('partners.rebate.history.agreements') }}</h4>
                <p v-for="a in ended" :key="a.agreement.uuid" class="rebate-history__row">
                    <RouterLink :to="rebateAgreementLink(a.agreement.uuid)"
                        >№ {{ a.agreement.number }}</RouterLink
                    >
                    · {{ formatDate(a.agreement.periodFrom) }} –
                    {{ formatDate(a.agreement.periodTo) }}
                </p>
            </template>
            <template v-if="left.length">
                <h4 class="rebate-history__sub">{{ t('partners.rebate.history.programs') }}</h4>
                <p v-for="p in left" :key="p.programUuid" class="rebate-history__row">
                    <RouterLink :to="rebateProgramLink(p.programUuid)">{{
                        t('partners.rebate.program', { number: p.number })
                    }}</RouterLink>
                    <template v-if="p.exitedOn">
                        · {{ t('partners.rebate.exited', { date: formatDate(p.exitedOn) }) }}
                    </template>
                </p>
            </template>
            <h4 class="rebate-history__sub">{{ t('partners.rebate.settlements.title') }}</h4>
            <PartnerRebateSettlements :settlements="settlements" :sources="sources" />
        </div>
    </div>
</template>

<style scoped>
.rebate-history {
    margin-top: 16px;
}

.rebate-history__sub {
    margin: 16px 0 8px;
    font-size: 14px;
}

.rebate-history__row {
    margin: 4px 0;
    font-size: 13px;
}
</style>
