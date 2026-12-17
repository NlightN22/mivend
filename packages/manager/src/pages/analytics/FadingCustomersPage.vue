<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState } from '@mivend/ui-kit';
import FadingCustomersTable from '../../components/fading/FadingCustomersTable.vue';
import { useFadingList } from '../../composables/useFadingList';
import { useAuthStore } from '../../stores/auth';

const { t, n } = useI18n();
const authStore = useAuthStore();
const state = useFadingList();
const administratorId = authStore.administrator?.id ?? 'anonymous';
const blocked = computed(() => state.outcome.value !== 'OK');
</script>

<template>
    <div class="fading-page">
        <div>
            <div class="fading-page__breadcrumb">{{ t('fadingCustomers.breadcrumb') }}</div>
            <h1 class="fading-page__title">
                {{ t('fadingCustomers.title') }}
                <GlossaryHint term="fadingCustomers" />
            </h1>
            <p class="fading-page__hint">{{ t('fadingCustomers.hint') }}</p>
        </div>
        <MvErrorState
            v-if="blocked"
            :title="t(`fadingCustomers.outcome.${state.outcome.value}.title`)"
            :message="t(`fadingCustomers.outcome.${state.outcome.value}.message`)"
            :retry-label="t('common.retry')"
            @retry="state.list.reload"
        />
        <template v-else>
            <p v-if="state.counts.value" class="fading-page__scope">
                {{ t('fadingCustomers.scope', { n: n(state.scopeCustomers.value) }) }}
            </p>
            <FadingCustomersTable :state="state" :administrator-id="administratorId" />
        </template>
    </div>
</template>

<style scoped>
.fading-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.fading-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.fading-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.fading-page__hint {
    margin: 6px 0 0;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}

.fading-page__scope {
    margin: 0;
    color: var(--app-text-body2);
    font-size: 14px;
}

@media (max-width: 800px) {
    .fading-page__breadcrumb {
        display: none;
    }

    .fading-page__title {
        font-size: 22px;
    }
}
</style>
