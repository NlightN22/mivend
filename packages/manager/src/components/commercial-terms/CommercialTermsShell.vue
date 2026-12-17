<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import CommercialTermsTabs from './CommercialTermsTabs.vue';
import GlossaryHint from '../GlossaryHint.vue';
import type { GlossaryTerm } from '../../utils/glossaryTerms';
import CommercialTermsCreateMenu from './CommercialTermsCreateMenu.vue';

defineProps<{ title: string; term: GlossaryTerm; hint?: string }>();
const { t } = useI18n();
</script>

<template>
    <div>
        <div class="commercial-shell__header">
            <div class="commercial-shell__breadcrumb">{{ t('commercialTerms.title') }}</div>
            <div class="commercial-shell__row">
                <h1 class="commercial-shell__title">
                    {{ title }}
                    <GlossaryHint :term="term" />
                </h1>
                <CommercialTermsCreateMenu />
            </div>
        </div>
        <CommercialTermsTabs />
        <p v-if="hint" class="commercial-shell__hint">{{ hint }}</p>
        <slot />
    </div>
</template>

<style scoped>
.commercial-shell__header {
    margin-bottom: 14px;
}

.commercial-shell__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.commercial-shell__breadcrumb,
.commercial-shell__hint {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0 0 6px;
}

.commercial-shell__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .commercial-shell__breadcrumb {
        display: none;
    }

    .commercial-shell__title {
        font-size: 22px;
    }
}
</style>
