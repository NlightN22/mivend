<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput } from '@mivend/ui-kit';
import { useDebouncedSearch } from '../../composables/useDebouncedSearch';
import { searchSites, type PartnerSiteItem } from '../../api/partnerSites';

defineProps<{ linkedIds: string[] }>();
const emit = defineEmits<{ pick: [site: PartnerSiteItem] }>();
const { t } = useI18n();
const search = useDebouncedSearch<PartnerSiteItem[]>(searchSites, []);

function pick(site: PartnerSiteItem): void {
    emit('pick', site);
    search.term.value = '';
}
</script>

<template>
    <div class="site-picker">
        <MvFormField :label="t('partners.sites.addLabel')">
            <MvInput
                v-model="search.term.value"
                :placeholder="t('partners.sites.addPlaceholder')"
            />
        </MvFormField>
        <p
            v-if="search.term.value.trim() && !search.loading.value && !search.results.value.length"
            class="site-picker__meta"
        >
            {{ t('partners.sites.noMatches') }}
        </p>
        <ul class="site-picker__list">
            <li v-for="s in search.results.value" :key="s.siteId" class="site-picker__row">
                <span class="site-picker__name">{{ s.name }}</span>
                <span class="site-picker__meta">{{ s.address || '—' }}</span>
                <span class="site-picker__meta">{{ s.counterpartyName }}</span>
                <MvButton
                    native-type="button"
                    :disabled="linkedIds.includes(String(s.siteId))"
                    @click="pick(s)"
                    >{{
                        linkedIds.includes(String(s.siteId))
                            ? t('partners.sites.alreadyLinked')
                            : t('partners.sites.add')
                    }}</MvButton
                >
            </li>
        </ul>
    </div>
</template>

<style scoped>
.site-picker__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.site-picker__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.site-picker__name {
    flex: 1 1 200px;
    font-weight: 600;
}

.site-picker__meta {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
