<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateTimeCell,
    MvInDevelopment,
    MvNotice,
    MvPanel,
    MvStatusBadge,
} from '@mivend/ui-kit';
import {
    portalRoleKey,
    portalUserName,
    unlistedUserCount,
    type PartnerPortalCounterparty,
    type PortalUserRow,
} from '../../api/partnerPortalUsers';
import { counterpartyCardPath } from '../../utils/counterpartyCard';

defineProps<{
    partnerId: string;
    rows: readonly PortalUserRow[];
    counterparties: readonly PartnerPortalCounterparty[];
    usersTotal: number;
    failed: boolean;
    loading: boolean;
    hasMore: boolean;
}>();
const emit = defineEmits<{ reload: []; loadMore: [] }>();
const { t } = useI18n();
const actions = ['invite', 'configure', 'assign', 'disable'] as const;
</script>

<template>
    <MvPanel data-testid="portal-users">
        <h2 class="portal-users__title">
            {{ t('partners.view.portal.usersTitle', { n: usersTotal }) }}
        </h2>
        <div class="portal-users__actions">
            <MvButton
                v-for="a in actions"
                :key="a"
                variant="secondary"
                native-type="button"
                disabled
                >{{ t(`partners.view.portal.actions.${a}`) }}</MvButton
            >
            <MvInDevelopment :badge="t('common.inDevelopment')" placeholder="" />
        </div>
        <MvNotice v-if="failed" variant="warning">
            {{ t('partners.portalUsers.loadFailed') }}
            <MvButton variant="secondary" native-type="button" @click="emit('reload')">{{
                t('partners.portalUsers.retry')
            }}</MvButton>
        </MvNotice>
        <p v-else-if="!loading && !rows.length" class="portal-users__muted">
            {{ t('partners.portalUsers.noUsers') }}
        </p>
        <div v-else class="portal-users__table">
            <div class="portal-users__row portal-users__row--head" aria-hidden="true">
                <span>{{ t('partners.view.portal.columns.user') }}</span>
                <span>{{ t('partners.view.portal.columns.role') }}</span>
                <span>{{ t('partners.view.portal.columns.email') }}</span>
                <span>{{ t('partners.view.portal.columns.phone') }}</span>
                <span>{{ t('partners.view.portal.columns.counterparty') }}</span>
                <span>{{ t('partners.view.portal.columns.status') }}</span>
                <span>{{ t('partners.view.portal.columns.lastLogin') }}</span>
            </div>
            <div
                v-for="r in rows"
                :key="r.user.id"
                class="portal-users__row"
                data-testid="portal-user"
            >
                <span>{{ portalUserName(r.user) || '—' }}</span>
                <span class="portal-users__muted">{{
                    portalRoleKey(r.user.portalRole)
                        ? t(portalRoleKey(r.user.portalRole)!)
                        : (r.user.portalRole ?? '—')
                }}</span>
                <span class="portal-users__email">{{ r.user.emailAddress }}</span>
                <span class="portal-users__muted" data-testid="portal-user-phone">{{
                    r.user.phoneNumber || '—'
                }}</span>
                <RouterLink
                    :to="counterpartyCardPath(r.counterpartyId, partnerId)"
                    class="portal-users__link"
                    >{{ r.counterpartyName }}</RouterLink
                >
                <MvStatusBadge :variant="r.user.active ? 'success' : 'danger'">{{
                    t(
                        r.user.active
                            ? 'customers.portalUsers.active'
                            : 'customers.portalUsers.deactivated',
                    )
                }}</MvStatusBadge>
                <span class="portal-users__muted" data-testid="portal-user-last-login">
                    <MvDateTimeCell
                        v-if="r.user.lastLoginAt"
                        :value="r.user.lastLoginAt as string"
                    />
                    <template v-else>{{ t('partners.view.portal.neverLoggedIn') }}</template>
                </span>
            </div>
            <p
                v-for="c in counterparties.filter(x => unlistedUserCount(x))"
                :key="c.counterpartyId"
                class="portal-users__muted"
            >
                {{ c.name }}: {{ t('partners.portalUsers.unlisted', { n: unlistedUserCount(c) }) }}
            </p>
        </div>
        <MvButton
            v-if="hasMore"
            variant="secondary"
            native-type="button"
            :disabled="loading"
            @click="emit('loadMore')"
            >{{ t('partners.portalUsers.loadMore') }}</MvButton
        >
    </MvPanel>
</template>

<style scoped>
.portal-users__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.portal-users__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
}

.portal-users__row {
    display: grid;
    grid-template-columns: 1.4fr 1fr 1.6fr 1fr 1.4fr 0.8fr 1fr;
    align-items: center;
    gap: 8px 12px;
    padding: 10px 0;
    border-bottom: 1px solid var(--app-border);
}

.portal-users__row--head {
    padding-top: 0;
    padding-bottom: 6px;
    color: var(--app-text-grey);
    font-size: 13px;
    font-weight: 600;
}

.portal-users__email {
    word-break: break-all;
}

.portal-users__muted {
    color: var(--app-text-grey);
    font-size: 13px;
}

.portal-users__link {
    color: var(--el-color-primary);
    text-decoration: none;
}

@media (max-width: 800px) {
    .portal-users__row--head {
        display: none;
    }

    .portal-users__row {
        grid-template-columns: 1fr 1fr;
    }
}
</style>
