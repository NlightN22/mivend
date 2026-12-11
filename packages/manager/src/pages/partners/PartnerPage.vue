<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { MvErrorState, MvNotice, MvSkeleton } from '@mivend/ui-kit';
import { fetchPartner, type PartnerCardData } from '../../api/partners';
import { useAuthStore } from '../../stores/auth';
import PartnerCredit from '../../components/partners/PartnerCredit.vue';
import PartnerCounterparties from '../../components/partners/PartnerCounterparties.vue';
import PartnerPortalUsers from '../../components/partners/PartnerPortalUsers.vue';
import PartnerResponsible from '../../components/partners/PartnerResponsible.vue';
import PartnerForm from '../../components/partners/PartnerForm.vue';
import PartnerSites from '../../components/partners/PartnerSites.vue';
import PartnerStructure from '../../components/partners/PartnerStructure.vue';
import { reviewReasonKey } from '../../api/partnerStructure';

const { t } = useI18n();
const route = useRoute();
const authStore = useAuthStore();
const id = computed(() => String(route.params.id));
const partner = ref<PartnerCardData | null>(null);
const loading = ref(true);
const failed = ref(false);
const formKey = ref(0);
const canEdit = computed(() => authStore.hasPermission('EditPartners'));
const canSeeCredit = computed(() => authStore.hasPermission('ReadCounterpartyCredit'));
const canPortalUsers = computed(() => authStore.hasPermission('ManageCounterpartyPortalAccess'));
const canStructure = computed(() => authStore.hasPermission('ManagePartnerStructure'));
const retired = computed(() => !!partner.value && partner.value.id !== id.value);

async function load(): Promise<void> {
    loading.value = true;
    failed.value = false;
    try {
        partner.value = await fetchPartner(id.value);
        formKey.value += 1;
    } catch (e) {
        console.warn('[partners] could not load the partner:', e);
        failed.value = true;
    } finally {
        loading.value = false;
    }
}
watch(id, load);
onMounted(load);
</script>

<template>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-if="failed"
        :title="t('partners.card.loadFailedTitle')"
        :message="t('partners.card.loadFailedMessage')"
        @retry="load"
    />
    <MvSkeleton v-else-if="loading && !partner" />
    <div v-else-if="!partner">
        <h1>{{ t('partners.card.notFound') }}</h1>
        <RouterLink to="/partners">{{ t('partners.card.back') }}</RouterLink>
    </div>
    <div v-else-if="retired" class="partner-card">
        <div class="partner-card__breadcrumb">
            <RouterLink to="/partners">{{ t('partners.page.breadcrumb') }}</RouterLink>
        </div>
        <MvNotice variant="warning">
            {{ t('partners.card.retired') }}
            <RouterLink :to="`/partners/${partner.id}`" class="partner-card__survivor">{{
                t('partners.card.openSurvivor', { name: partner.name })
            }}</RouterLink>
        </MvNotice>
    </div>
    <div v-else class="partner-card">
        <div class="partner-card__breadcrumb">
            <RouterLink to="/partners">{{ t('partners.page.breadcrumb') }}</RouterLink> /
            {{ partner.number }}
        </div>
        <h1 class="partner-card__title">{{ partner.name }}</h1>
        <MvNotice v-if="partner.reviewReason" variant="warning">
            {{ t('partners.review.notice', { reason: t(reviewReasonKey(partner.reviewReason)) }) }}
        </MvNotice>
        <p class="partner-card__number">{{ t('partners.card.number', { n: partner.number }) }}</p>
        <PartnerResponsible :partner="partner" :can-edit="canEdit" @saved="load" />
        <PartnerForm
            :key="formKey"
            :partner="partner"
            :can-edit="canEdit"
            @saved="load"
            @cancel="load"
        />
        <PartnerCredit v-if="canSeeCredit" :key="`credit-${formKey}`" :partner-id="partner.id" />
        <PartnerCounterparties
            :key="formKey"
            :partner-id="partner.id"
            :can-edit="canEdit"
            @changed="load"
        />
        <PartnerPortalUsers
            v-if="canPortalUsers"
            :key="`portal-${formKey}`"
            :partner-id="partner.id"
        />
        <PartnerSites :key="`sites-${formKey}`" :partner-id="partner.id" :can-edit="canEdit" />
        <PartnerStructure
            v-if="canStructure"
            :partner="partner"
            :counterparty-count="partner.counterpartyCount"
            @changed="load"
        />
    </div>
</template>

<style scoped>
.partner-card {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.partner-card__breadcrumb,
.partner-card__number {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0;
}

.partner-card__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.partner-card__survivor {
    color: inherit;
    font-weight: 600;
}

.partner-card__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}
</style>
