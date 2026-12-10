<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import { portalRoleKey, portalUserName, unlistedUserCount } from '../../api/partnerPortalUsers';
import { usePartnerPortalUsers } from '../../composables/usePartnerPortalUsers';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const state = usePartnerPortalUsers(toRef(props, 'partnerId'));
</script>

<template>
    <MvPanel>
        <h2 class="partner-pu__title">{{ t('partners.portalUsers.title') }}</h2>
        <p class="partner-pu__hint">{{ t('partners.portalUsers.hint') }}</p>
        <MvNotice v-if="state.failed.value" variant="warning">
            {{ t('partners.portalUsers.loadFailed') }}
            <MvButton variant="secondary" native-type="button" @click="state.reload()">{{
                t('partners.portalUsers.retry')
            }}</MvButton>
        </MvNotice>
        <ul class="partner-pu__list">
            <li v-for="c in state.items.value" :key="c.counterpartyId" class="partner-pu__group">
                <RouterLink :to="`/customers/${c.counterpartyId}`" class="partner-pu__name">{{
                    c.name
                }}</RouterLink>
                <p v-if="!c.users.length" class="partner-pu__empty">
                    {{ t('partners.portalUsers.noUsers') }}
                </p>
                <ul v-else class="partner-pu__users">
                    <li v-for="u in c.users" :key="u.id" class="partner-pu__user">
                        <span class="partner-pu__email">{{ u.emailAddress }}</span>
                        <span class="partner-pu__meta">{{ portalUserName(u) || '—' }}</span>
                        <span class="partner-pu__meta">{{
                            portalRoleKey(u.portalRole)
                                ? t(portalRoleKey(u.portalRole)!)
                                : (u.portalRole ?? '—')
                        }}</span>
                        <MvStatusBadge :variant="u.active ? 'success' : 'danger'">{{
                            t(
                                u.active
                                    ? 'customers.portalUsers.active'
                                    : 'customers.portalUsers.deactivated',
                            )
                        }}</MvStatusBadge>
                    </li>
                    <li v-if="unlistedUserCount(c)" class="partner-pu__meta">
                        {{ t('partners.portalUsers.unlisted', { n: unlistedUserCount(c) }) }}
                    </li>
                </ul>
            </li>
        </ul>
        <MvButton
            v-if="state.items.value.length < state.totalItems.value"
            variant="secondary"
            native-type="button"
            :disabled="state.loading.value"
            @click="state.loadMore()"
            >{{ t('partners.portalUsers.loadMore') }}</MvButton
        >
    </MvPanel>
</template>

<style scoped>
.partner-pu__title {
    margin: 0 0 4px;
    font-size: 18px;
}

.partner-pu__hint,
.partner-pu__meta,
.partner-pu__empty {
    color: var(--app-text-grey);
    font-size: 13px;
}

.partner-pu__hint {
    margin: 0 0 12px;
}

.partner-pu__list,
.partner-pu__users {
    list-style: none;
    margin: 0;
    padding: 0;
}

.partner-pu__group {
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.partner-pu__name {
    font-weight: 600;
    color: var(--el-color-primary);
    text-decoration: none;
}

.partner-pu__name:hover,
.partner-pu__name:focus-visible {
    text-decoration: underline;
}

.partner-pu__empty {
    margin: 4px 0 0;
}

.partner-pu__user {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 16px;
    padding: 4px 0;
}

.partner-pu__email {
    flex: 1 1 240px;
    word-break: break-all;
}
</style>
