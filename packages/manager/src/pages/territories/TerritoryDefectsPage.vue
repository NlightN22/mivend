<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import TerritoryDefectsTable from '../../components/territories/TerritoryDefectsTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const administratorId = computed(() => authStore.administrator?.id ?? 'anonymous');
</script>

<template>
    <div>
        <div class="territory-defects__header">
            <div class="territory-defects__breadcrumb">
                {{ t('territories.defects.breadcrumb') }}
            </div>
            <h1 class="territory-defects__title">
                {{ t('territories.defects.title') }}
                <GlossaryHint term="territoryDefect" />
            </h1>
            <p class="territory-defects__hint">{{ t('territories.defects.hint') }}</p>
        </div>
        <TerritoryDefectsTable :administrator-id="administratorId" />
    </div>
</template>

<style scoped>
.territory-defects__header {
    margin-bottom: 14px;
}

.territory-defects__breadcrumb,
.territory-defects__hint {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0 0 6px;
}

.territory-defects__title {
    margin: 0 0 6px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .territory-defects__breadcrumb {
        display: none;
    }

    .territory-defects__title {
        font-size: 22px;
    }
}
</style>
