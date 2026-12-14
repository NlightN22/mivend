<script setup lang="ts">
import { onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import DiscountsList from '../../components/discounts/DiscountsList.vue';

// The register of special commercial terms: the portal's discount requests and grants led by the card fields. A card links here with `?counterparty=<id>` to start a new request for it.
const { t } = useI18n();
const route = useRoute();
const router = useRouter();

function create(query: Record<string, string> = {}): void {
    void router.push({ name: 'special-terms-new', query });
}

onMounted(() => {
    const id = route.query.counterparty;
    if (typeof id === 'string' && id) {
        void router.replace({ name: 'special-terms-new', query: { counterparty: id } });
    }
});
</script>

<template>
    <div class="special-terms-page">
        <div>
            <div class="special-terms-page__breadcrumb">
                {{ t('specialTerms.page.breadcrumb') }}
            </div>
            <h1 class="special-terms-page__title">{{ t('specialTerms.page.title') }}</h1>
        </div>

        <DiscountsList
            variant="special-terms"
            @new="create()"
            @renew="create({ renew: $event.id })"
        />
    </div>
</template>

<style scoped>
.special-terms-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.special-terms-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.special-terms-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .special-terms-page__breadcrumb {
        display: none;
    }

    .special-terms-page__title {
        font-size: 22px;
    }
}
</style>
