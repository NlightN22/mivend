<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';

const { t } = useI18n();
const canManage = useAuthStore().hasPermission('ManageSalesChannels');
</script>

<template>
    <div class="no-channels" role="status">
        <p class="no-channels__title">{{ t('territories.noChannels.title') }}</p>
        <p class="no-channels__hint">{{ t('territories.noChannels.hint') }}</p>
        <router-link v-if="canManage" class="no-channels__link" to="/settings/sales-channels">
            {{ t('territories.noChannels.action') }}
        </router-link>
    </div>
</template>

<style scoped>
.no-channels {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 16px 0;
}

.no-channels__title {
    margin: 0;
    font-weight: 600;
}

.no-channels__hint {
    margin: 0;
    color: var(--app-text-grey);
}
.no-channels__link {
    color: var(--el-color-primary-dark-2);
    text-decoration: underline;
    width: fit-content;
}
</style>
