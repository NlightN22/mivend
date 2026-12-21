<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';

import type { CustomerCardFacts } from '../../api/customerCardFacts';

defineProps<{ twins: CustomerCardFacts['innTwins'] }>();

const { t } = useI18n();
</script>

<template>
    <MvNotice variant="warning" class="inn-duplicate">
        <span>{{ t('customers.detail.innDuplicate') }}</span>
        <ul v-if="twins.length" class="inn-duplicate__list">
            <li v-for="twin in twins" :key="twin.id">
                <RouterLink :to="{ name: 'customer-detail', params: { id: twin.id } }">
                    {{ twin.shortName }}
                </RouterLink>
                <span v-if="twin.hasPortalAccess">
                    · {{ t('customers.detail.innTwinHasAccess') }}
                </span>
            </li>
        </ul>
        <span v-else>{{ t('customers.detail.innTwinsHidden') }}</span>
    </MvNotice>
</template>

<style scoped>
.inn-duplicate {
    max-width: 100%;
    overflow-wrap: anywhere;
}

.inn-duplicate__list {
    margin: var(--space-1) 0 0;
    padding-left: var(--space-4);
}
</style>
