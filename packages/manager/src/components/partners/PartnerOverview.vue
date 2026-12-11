<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import { MvPanel } from '@mivend/ui-kit';
import { attentionIssues, type PartnerTab } from '../../api/partnerCardTabs';
import type { PartnerCardData } from '../../api/partners';
import { reviewReasonKey } from '../../api/partnerStructure';
import PartnerForm from './PartnerForm.vue';
import PartnerResponsible from './PartnerResponsible.vue';

const props = defineProps<{
    partner: PartnerCardData;
    canEdit: boolean;
    tabs: readonly PartnerTab[];
    linkFor: (tab: PartnerTab) => RouteLocationRaw;
    sites: number | null;
    portalUsers: number | null;
    portalUsersPartial: boolean;
}>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const issues = computed(() => attentionIssues(props.partner, props.sites));
const portalValue = computed(() =>
    props.portalUsers === null ? '—' : `${props.portalUsers}${props.portalUsersPartial ? '+' : ''}`,
);
const counts = computed(() => [
    { tab: 'structure' as const, value: String(props.partner.counterpartyCount) },
    { tab: 'sites' as const, value: props.sites === null ? '—' : String(props.sites) },
    ...(props.tabs.includes('portal')
        ? [{ tab: 'portal' as const, value: portalValue.value }]
        : []),
]);
</script>

<template>
    <div class="partner-overview">
        <MvPanel v-if="issues.length" data-testid="partner-attention">
            <h2 class="partner-overview__title">{{ t('partners.overview.attention') }}</h2>
            <ul class="partner-overview__issues">
                <li v-for="issue in issues" :key="issue">
                    <template v-if="issue === 'review'">{{
                        t('partners.overview.issues.review', {
                            reason: t(reviewReasonKey(partner.reviewReason ?? '')),
                        })
                    }}</template>
                    <template v-else>{{ t(`partners.overview.issues.${issue}`) }}</template>
                </li>
            </ul>
        </MvPanel>
        <MvPanel>
            <h2 class="partner-overview__title">{{ t('partners.overview.summary') }}</h2>
            <ul class="partner-overview__counts">
                <li v-for="c in counts" :key="c.tab">
                    <RouterLink :to="linkFor(c.tab)" class="partner-overview__count">
                        <strong>{{ c.value }}</strong>
                        <span>{{ t(`partners.overview.counts.${c.tab}`) }}</span>
                    </RouterLink>
                </li>
            </ul>
        </MvPanel>
        <PartnerResponsible :partner="partner" :can-edit="canEdit" @saved="emit('saved')" />
        <PartnerForm
            :partner="partner"
            :can-edit="canEdit"
            @saved="emit('saved')"
            @cancel="emit('saved')"
        />
    </div>
</template>

<style scoped>
.partner-overview {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.partner-overview__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-overview__issues {
    margin: 0;
    padding-left: 20px;
}

.partner-overview__counts {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    list-style: none;
    margin: 0;
    padding: 0;
}

.partner-overview__count {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 140px;
    padding: 12px 16px;
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius-md, 12px);
    color: inherit;
    text-decoration: none;
}

.partner-overview__count strong {
    font-size: 22px;
}

.partner-overview__count span {
    color: var(--app-text-grey);
    font-size: 13px;
}

.partner-overview__count:hover,
.partner-overview__count:focus-visible {
    border-color: var(--el-color-primary);
}
</style>
