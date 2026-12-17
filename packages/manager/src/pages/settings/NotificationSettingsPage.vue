<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import NotificationTypeRow from '../../components/settings/NotificationTypeRow.vue';
import { useNotificationTypeSettings } from '../../composables/useNotificationTypeSettings';

const { t } = useI18n();
const auth = useAuthStore();
const canRead = computed(() => auth.hasPermission('ReadSettings'));
const canEdit = computed(() => auth.hasPermission('UpdateSettings'));
const { types, loading, loadFailed, saveFailedCode, save } = useNotificationTypeSettings();
</script>

<template>
    <div v-if="!canRead" class="notification-settings">
        <h1>{{ t('settingsSystem.notAuthorized') }}</h1>
    </div>
    <div v-else class="notification-settings">
        <h1 class="notification-settings__title">
            {{ t('notificationSettings.title') }}
            <GlossaryHint term="notificationSettings" />
        </h1>
        <p class="notification-settings__hint">{{ t('notificationSettings.hint') }}</p>
        <MvNotice v-if="loadFailed" variant="warning">{{
            t('notificationSettings.loadFailed')
        }}</MvNotice>
        <p v-else-if="!loading && types.length === 0">{{ t('notificationSettings.empty') }}</p>
        <ul v-else class="notification-settings__list">
            <NotificationTypeRow
                v-for="item in types"
                :key="item.code"
                :type="item"
                :can-edit="canEdit"
                :failed="saveFailedCode === item.code"
                @save="save"
            />
        </ul>
    </div>
</template>

<style scoped>
.notification-settings__title {
    margin: 0 0 6px;
    font-size: 24px;
    letter-spacing: -0.03em;
}
.notification-settings__hint {
    margin: 0 0 14px;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
.notification-settings__list {
    margin: 0;
    padding: 0;
    list-style: none;
}
</style>
