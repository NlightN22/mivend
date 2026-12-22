<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvActionMenu, notify } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { commercialTermsCreateEntries } from '../../api/commercialTerms';
import { permissionReason } from '../../utils/permissionReason';

const i18n = useI18n();
const { t } = i18n;
const router = useRouter();
const authStore = useAuthStore();
const entries = computed(() =>
    commercialTermsCreateEntries(p => authStore.hasPermission(p)).map(e => ({
        ...e,
        reason: e.allowed
            ? ''
            : permissionReason(i18n, [e.right, ...(e.alsoRight ? [e.alsoRight] : [])], 'all'),
    })),
);
const items = computed(() =>
    entries.value.map(e => ({
        key: e.key,
        label: t(e.labelKey),
        blocked: !e.allowed,
        title: e.allowed ? undefined : e.reason,
    })),
);

function select(key: string): void {
    const target = entries.value.find(e => e.key === key);
    if (!target) return;
    if (target.allowed) void router.push(target.path);
    else notify(target.reason, 'warning', { ephemeral: true });
}
</script>

<template>
    <MvActionMenu :items="items" :label="t('commercialTerms.create.button')" @select="select">
        <span class="commercial-create" data-testid="commercial-create">{{
            t('commercialTerms.create.button')
        }}</span>
    </MvActionMenu>
</template>

<style scoped>
.commercial-create {
    font-weight: 600;
}
</style>
