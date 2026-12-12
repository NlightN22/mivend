<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvAvatar, MvPanel } from '@mivend/ui-kit';
import {
    portalUserName,
    type PartnerPortalCounterparty,
    type PortalUserRow,
} from '../../api/partnerPortalUsers';

const SHOWN_USERS = 6;
const props = defineProps<{
    partnerName: string;
    counterparties: readonly PartnerPortalCounterparty[];
    totalCounterparties: number;
    rows: readonly PortalUserRow[];
    usersTotal: number;
}>();
const { t } = useI18n();
const shownUsers = computed(() => props.rows.slice(0, SHOWN_USERS));
const more = computed(() => Math.max(props.usersTotal - SHOWN_USERS, 0));
</script>

<template>
    <MvPanel :title="t('partners.view.portal.structure.title')" data-testid="portal-structure">
        <div class="portal-structure">
            <div class="portal-structure__node">
                <strong>{{ partnerName }}</strong>
                <span class="portal-structure__hint">{{
                    t('partners.view.portal.structure.partner')
                }}</span>
            </div>
            <div class="portal-structure__node">
                <strong>{{
                    t('partners.view.portal.structure.counterparties', { n: totalCounterparties })
                }}</strong>
                <ul class="portal-structure__list">
                    <li v-for="c in counterparties" :key="c.counterpartyId">{{ c.name }}</li>
                </ul>
            </div>
            <div class="portal-structure__node">
                <strong>{{ t('partners.view.portal.structure.users', { n: usersTotal }) }}</strong>
                <div class="portal-structure__avatars">
                    <MvAvatar
                        v-for="r in shownUsers"
                        :key="r.user.id"
                        :name="portalUserName(r.user) || r.user.emailAddress"
                        size="sm"
                    />
                    <span v-if="more" class="portal-structure__hint">+{{ more }}</span>
                </div>
            </div>
        </div>
    </MvPanel>
</template>

<style scoped>
.portal-structure {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 12px;
}

.portal-structure__node {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 16px;
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius-md, 12px);
}

.portal-structure__list {
    margin: 0;
    padding-left: 18px;
    font-size: 13px;
}

.portal-structure__avatars {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
}

.portal-structure__hint {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
