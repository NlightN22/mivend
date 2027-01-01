<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import ContractsRegisterList from '../../components/contracts/ContractsRegisterList.vue';

const { t } = useI18n();
</script>

<template>
    <div class="register-page">
        <h1 class="register-page__title">
            {{ t('contracts.register.title') }}
            <GlossaryHint term="contract" />
        </h1>
        <ContractsRegisterList />
    </div>
</template>

<style scoped>
.register-page__title {
    margin: 0 0 14px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .register-page__title {
        font-size: 22px;
    }
}
</style>
