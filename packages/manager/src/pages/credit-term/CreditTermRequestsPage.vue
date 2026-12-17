<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import CreditTermList from '../../components/credit-term/CreditTermList.vue';

const { t } = useI18n();
</script>

<template>
    <div class="credit-term-page">
        <h1 class="credit-term-page__title">
            {{ t('creditTerm.title') }}
            <GlossaryHint term="creditTermRequest" />
        </h1>
        <CreditTermList />
    </div>
</template>

<style scoped>
.credit-term-page__title {
    margin: 0 0 14px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .credit-term-page__title {
        font-size: 22px;
    }
}
</style>
