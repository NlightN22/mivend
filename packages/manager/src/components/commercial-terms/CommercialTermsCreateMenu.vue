<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvActionMenu } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { visibleCommercialTermsCreate } from '../../api/commercialTerms';

const { t } = useI18n();
const router = useRouter();
const authStore = useAuthStore();
const entries = computed(() => visibleCommercialTermsCreate(p => authStore.hasPermission(p)));
const items = computed(() => entries.value.map(e => ({ key: e.key, label: t(e.labelKey) })));

function select(key: string): void {
    const target = entries.value.find(e => e.key === key);
    if (target) void router.push(target.path);
}
</script>

<template>
    <MvActionMenu
        v-if="entries.length"
        :items="items"
        :label="t('commercialTerms.create.button')"
        @select="select"
    >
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
