<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import type { PortalSummary } from '../../api/partnerPortalUsers';

defineProps<{ summary: PortalSummary }>();
const { t } = useI18n();
const figure = (n: number, partial: boolean): string => `${n}${partial ? '+' : ''}`;
</script>

<template>
    <div class="portal-summary">
        <MvPanel data-testid="portal-summary">
            <MvStatusBadge :variant="summary.hasActiveAccess ? 'success' : 'neutral'">{{
                t(
                    summary.hasActiveAccess
                        ? 'partners.view.portal.active'
                        : 'partners.view.portal.inactive',
                )
            }}</MvStatusBadge>
            <p class="portal-summary__hint">{{ t('partners.view.portal.hint') }}</p>
            <dl class="portal-summary__stats">
                <div>
                    <dd data-testid="portal-users-count">
                        {{ figure(summary.users, summary.partial) }}
                    </dd>
                    <dt>{{ t('partners.view.portal.stats.users') }}</dt>
                </div>
                <div>
                    <dd data-testid="portal-counterparties-count">
                        {{ figure(summary.counterpartiesWithAccess, summary.partial) }}
                    </dd>
                    <dt>{{ t('partners.view.portal.stats.counterparties') }}</dt>
                </div>
            </dl>
        </MvPanel>
        <MvNotice variant="info">
            <strong>{{ t('partners.view.portal.how.title') }}.</strong>
            {{ t('partners.view.portal.how.text') }}
        </MvNotice>
    </div>
</template>

<style scoped>
.portal-summary {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 16px;
    align-items: start;
}

.portal-summary__hint {
    margin: 8px 0 12px;
    color: var(--app-text-grey);
    font-size: 13px;
}

.portal-summary__stats {
    display: flex;
    gap: 32px;
    margin: 0;
}

.portal-summary__stats dd {
    margin: 0;
    font-size: 22px;
    font-weight: 600;
}

.portal-summary__stats dt {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
