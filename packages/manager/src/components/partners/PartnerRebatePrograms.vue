<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatDate, formatMoney } from '../../i18n/format';
import type { PartnerRebateProgram } from '../../api/partnerRebateCard';
import { rebateProgramLink } from '../../utils/relatedDocuments';
import PartnerRebateProgress from './PartnerRebateProgress.vue';

const props = defineProps<{ programs: PartnerRebateProgram[] }>();
const { t } = useI18n();
// A rejoin still with the approvers, or refused by them, stays beside the running ones.
const shown = computed(() => props.programs.filter(p => p.participationStatus !== 'exited'));
</script>

<template>
    <p v-if="shown.length === 0" class="rebate-programs__meta">
        {{ t('partners.rebate.noPrograms') }}
    </p>
    <article
        v-for="p in shown"
        :key="p.programUuid"
        class="rebate-programs__item"
        data-testid="partner-rebate-program"
    >
        <RouterLink class="rebate-programs__number" :to="rebateProgramLink(p.programUuid)">{{
            t('partners.rebate.program', { number: p.number })
        }}</RouterLink>
        <p class="rebate-programs__meta">
            {{
                t('partners.rebate.programPeriod', {
                    from: formatDate(p.periodFrom),
                    to: formatDate(p.periodTo),
                })
            }}
        </p>
        <p v-if="p.participationStatus !== 'joined'" class="rebate-programs__meta">
            {{
                t(
                    p.participationStatus === 'approval'
                        ? 'partners.rebate.pendingRejoin'
                        : 'partners.rebate.declinedRejoin',
                )
            }}
        </p>
        <PartnerRebateProgress
            v-else-if="p.progress"
            :agreement="{ scale: p.scale, currency: p.currency, status: p.status }"
            :progress="p.progress"
        />
        <p v-else class="rebate-programs__meta">
            {{
                t(
                    p.outsideScope
                        ? 'partners.rebate.outsideProgramScope'
                        : 'partners.rebate.noProgramFact',
                )
            }}
        </p>
        <p v-if="p.forecastAmount != null" class="rebate-programs__amount">
            {{
                t('partners.rebate.amounts.forecast', {
                    amount: formatMoney(p.forecastAmount, p.currency),
                })
            }}
        </p>
    </article>
</template>

<style scoped>
.rebate-programs__item {
    padding: 8px 0;
    border-bottom: 1px solid var(--el-border-color);
}

.rebate-programs__number {
    font-weight: 600;
}

.rebate-programs__meta {
    margin: 4px 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.rebate-programs__amount {
    margin: 4px 0;
    font-size: 14px;
}
</style>
