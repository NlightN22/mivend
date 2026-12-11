<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import SiteLinkPicker from '../SiteLinkPicker.vue';
import type { PartnerSiteItem } from '../../../api/partnerSites';

const props = defineProps<{
    counterpartyId: string;
    ownSites: PartnerSiteItem[];
    extraSites: PartnerSiteItem[];
    noSites: boolean;
}>();
const emit = defineEmits<{ add: [site: PartnerSiteItem]; remove: [siteId: string] }>();
const { t } = useI18n();

const excluded = (site: PartnerSiteItem): boolean =>
    site.counterpartyId === props.counterpartyId ||
    props.extraSites.some(s => s.siteId === site.siteId);
</script>

<template>
    <div class="wizard-sites" data-field="sites">
        <section>
            <h2 class="wizard-sites__title">{{ t('partners.wizard.sites.own') }}</h2>
            <p class="wizard-sites__meta">{{ t('partners.wizard.sites.ownHint') }}</p>
            <p v-if="!ownSites.length" class="wizard-sites__meta">
                {{ t('partners.wizard.sites.ownEmpty') }}
            </p>
            <ul class="wizard-sites__list">
                <li v-for="s in ownSites" :key="s.siteId" class="wizard-sites__row">
                    <span class="wizard-sites__name">{{ s.name }}</span>
                    <span class="wizard-sites__meta">{{ s.address || '—' }}</span>
                </li>
            </ul>
        </section>
        <section>
            <h2 class="wizard-sites__title">{{ t('partners.wizard.sites.extra') }}</h2>
            <ul class="wizard-sites__list">
                <li v-for="s in extraSites" :key="s.siteId" class="wizard-sites__row">
                    <span class="wizard-sites__name">{{ s.name }}</span>
                    <span class="wizard-sites__meta">{{ s.address || '—' }}</span>
                    <span class="wizard-sites__meta">{{ s.counterpartyName }}</span>
                    <MvButton
                        variant="secondary"
                        native-type="button"
                        @click="emit('remove', s.siteId)"
                        >{{ t('partners.wizard.sites.remove') }}</MvButton
                    >
                </li>
            </ul>
            <SiteLinkPicker :exclude="excluded" @pick="emit('add', $event)" />
        </section>
        <MvNotice v-if="noSites" variant="warning">{{
            t('partners.wizard.sites.skipWarning')
        }}</MvNotice>
    </div>
</template>

<style scoped>
.wizard-sites {
    display: flex;
    flex-direction: column;
    gap: 20px;
}

.wizard-sites__title {
    margin: 0 0 6px;
    font-size: 16px;
}

.wizard-sites__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.wizard-sites__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.wizard-sites__name {
    flex: 1 1 200px;
    font-weight: 600;
}

.wizard-sites__meta {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0;
}
</style>
