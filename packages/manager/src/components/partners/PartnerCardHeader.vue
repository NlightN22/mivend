<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import GlossaryHint from '../GlossaryHint.vue';
import { MvActionMenu, MvButton, MvNotice, MvStatusBadge } from '@mivend/ui-kit';
import { structureOperations } from '../../api/partnerCardTabs';
import type { PartnerCardData } from '../../api/partners';
import { reviewReasonKey, type StructureKind } from '../../api/partnerStructure';
import { usePartnerLifecycleStates } from '../../composables/usePartnerLifecycleStates';
import PartnerLifecycleBadge from './PartnerLifecycleBadge.vue';
import PartnerOrderAction from './PartnerOrderAction.vue';

const props = defineProps<{ partner: PartnerCardData; canStructure: boolean }>();
const emit = defineEmits<{ operation: [kind: StructureKind] }>();
const { t } = useI18n();
const lifecycle = usePartnerLifecycleStates(computed(() => [props.partner.id]));
const lifecycleState = computed(
    () => lifecycle.byPartner.value.get(props.partner.id)?.state ?? null,
);
const operations = computed(() =>
    structureOperations(props.partner, props.partner.counterpartyCount),
);
const menuItems = computed(() =>
    operations.value
        .filter(op => op.kind !== 'resolve')
        .map(op => ({
            key: op.kind,
            label: t(`partners.structure.titles.${op.kind}`),
            disabled: op.disabled,
        })),
);
const canResolve = computed(() => props.canStructure && !!props.partner.reviewReason);
</script>

<template>
    <header class="partner-header" data-testid="partner-header">
        <div class="partner-header__breadcrumb">
            <RouterLink to="/partners">{{ t('partners.page.breadcrumb') }}</RouterLink> /
            {{ partner.number }}
        </div>
        <div class="partner-header__row">
            <div class="partner-header__main">
                <h1 class="partner-header__title">
                    {{ partner.name }}
                    <GlossaryHint term="partner" />
                </h1>
                <p class="partner-header__meta">
                    <span>{{ t('partners.card.number', { n: partner.number }) }}</span>
                    <MvStatusBadge :variant="partner.status === 'active' ? 'success' : 'neutral'">{{
                        t(`partners.status.${partner.status}`)
                    }}</MvStatusBadge>
                    <span v-if="lifecycleState" class="partner-header__manager">
                        {{ t('partners.lifecycle.current') }}
                        <PartnerLifecycleBadge :state="lifecycleState" />
                    </span>
                    <span v-if="partner.responsibleName" class="partner-header__manager">
                        {{ t('partners.card.manager') }}
                        <strong>{{ partner.responsibleName }}</strong>
                    </span>
                    <MvStatusBadge v-else variant="warning">{{
                        t('partners.responsible.none')
                    }}</MvStatusBadge>
                </p>
            </div>
            <div class="partner-header__actions">
                <PartnerOrderAction :partner="{ id: partner.id, name: partner.name }" />
                <MvButton
                    v-if="canResolve"
                    native-type="button"
                    @click="emit('operation', 'resolve')"
                    >{{ t('partners.structure.titles.resolve') }}</MvButton
                >
                <MvActionMenu
                    v-if="canStructure"
                    :items="menuItems"
                    :label="t('partners.card.structureMenu')"
                    @select="emit('operation', $event as StructureKind)"
                />
            </div>
        </div>
        <MvNotice v-if="partner.reviewReason" variant="warning">
            {{ t('partners.review.notice', { reason: t(reviewReasonKey(partner.reviewReason)) }) }}
        </MvNotice>
    </header>
</template>

<style scoped>
.partner-header {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.partner-header__breadcrumb,
.partner-header__meta {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0;
}

.partner-header__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.partner-header__row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
}

.partner-header__title {
    margin: 0 0 6px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.partner-header__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
}

.partner-header__actions {
    display: flex;
    align-items: center;
    gap: 8px;
}

@media (max-width: 800px) {
    .partner-header__title {
        font-size: 22px;
    }
}
</style>
