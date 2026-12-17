<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import ExpiringContractsList from '../../components/contracts/ExpiringContractsList.vue';

const { t } = useI18n();
</script>

<template>
    <div class="expiring-page">
        <h1 class="expiring-page__title">
            {{ t('contracts.expiring.title') }}
            <GlossaryHint term="contract" />
        </h1>
        <ExpiringContractsList />
    </div>
</template>

<style scoped>
.expiring-page__title {
    margin: 0 0 14px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .expiring-page__title {
        font-size: 22px;
    }
}
</style>
