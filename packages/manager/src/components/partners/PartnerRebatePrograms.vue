<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatDate, formatMoney } from '../../i18n/format';
import type { PartnerRebateProgram } from '../../api/partnerRebateCard';
import { forecastAmount } from '../../utils/partnerRebateCard';
import { rebateProgramLink } from '../../utils/relatedDocuments';
import PartnerRebateProgress from './PartnerRebateProgress.vue';

const props = defineProps<{ programs: PartnerRebateProgram[] }>();
const { t } = useI18n();
const joined = computed(() => props.programs.filter(p => p.participationStatus === 'joined'));
</script>

<template>
    <p v-if="joined.length === 0" class="rebate-programs__meta">
        {{ t('partners.rebate.noPrograms') }}
    </p>
    <article
        v-for="p in joined"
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
        <PartnerRebateProgress
            v-if="p.progress"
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
        <p v-if="p.progress" class="rebate-programs__amount">
            {{
                t('partners.rebate.amounts.forecast', {
                    amount: formatMoney(
                        forecastAmount(p.progress, p.limitPerParticipant ?? null),
                        p.currency,
                    ),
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
