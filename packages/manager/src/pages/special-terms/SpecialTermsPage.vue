<script setup lang="ts">
import { onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import DiscountsList from '../../components/discounts/DiscountsList.vue';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';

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
    <CommercialTermsShell term="specialTerms" :title="t('specialTerms.page.title')">
        <DiscountsList
            variant="special-terms"
            @new="create()"
            @renew="create({ renew: $event.id })"
        />
    </CommercialTermsShell>
</template>
