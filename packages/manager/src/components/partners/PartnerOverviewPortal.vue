<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import { MvPanel, MvStatusBadge } from '@mivend/ui-kit';

defineProps<{
    users: number | null;
    partial: boolean;
    portalLink: RouteLocationRaw | null;
}>();
const { t } = useI18n();
</script>

<template>
    <MvPanel
        :title="t('partners.view.overview.portal.title')"
        data-testid="partner-overview-portal"
    >
        <p v-if="users === null" class="overview-portal__hint">—</p>
        <template v-else>
            <MvStatusBadge :variant="users > 0 ? 'success' : 'neutral'">{{
                t(
                    users > 0
                        ? 'partners.view.overview.portal.granted'
                        : 'partners.view.overview.portal.none',
                )
            }}</MvStatusBadge>
            <p class="overview-portal__hint">
                {{
                    users > 0
                        ? t('partners.view.overview.portal.users', {
                              n: `${users}${partial ? '+' : ''}`,
                          })
                        : t('partners.view.overview.portal.noUsers')
                }}
            </p>
        </template>
        <RouterLink v-if="portalLink" :to="portalLink" class="overview-portal__link">{{
            t('partners.view.overview.portal.manage')
        }}</RouterLink>
    </MvPanel>
</template>

<style scoped>
.overview-portal__hint {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.overview-portal__link {
    display: block;
    margin-top: 12px;
    color: var(--el-color-primary);
    text-decoration: none;
}
</style>
