<script setup lang="ts">
import { ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvModal, MvNotice, MvPagination, MvPanel } from '@mivend/ui-kit';
import { usePartnerSites } from '../../composables/usePartnerSites';
import type { PartnerSiteItem } from '../../api/partnerSites';
import PartnerSiteRow from './PartnerSiteRow.vue';
import SiteLinkPicker from './SiteLinkPicker.vue';

const props = defineProps<{ partnerId: string; canEdit: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const state = usePartnerSites(toRef(props, 'partnerId'));
const unlinking = ref<PartnerSiteItem | null>(null);

async function confirmUnlink(): Promise<void> {
    const site = unlinking.value;
    if (!site) return;
    if (await state.unlink(String(site.siteId))) emit('changed');
    unlinking.value = null;
}

async function link(siteId: string): Promise<void> {
    if (await state.link(siteId)) emit('changed');
}
</script>

<template>
    <MvPanel>
        <h2 class="partner-sites__title">
            {{
                state.loaded.value
                    ? t('partners.sites.title', { n: state.totalItems.value })
                    : t('partners.sites.titleBare')
            }}
        </h2>
        <MvNotice v-if="state.error.value" variant="warning">{{ t(state.error.value) }}</MvNotice>
        <p v-if="!state.loading.value && !state.items.value.length" class="partner-sites__empty">
            {{ t('partners.sites.empty') }}
        </p>
        <ul class="partner-sites__list">
            <PartnerSiteRow
                :partner-id="partnerId"
                v-for="s in state.items.value"
                :key="s.siteId"
                :site="s"
                :can-edit="canEdit"
                @unlink="unlinking = $event"
            />
        </ul>
        <MvPagination
            v-if="state.totalItems.value > state.pageSize"
            v-model:page="state.page.value"
            :page-size="state.pageSize"
            :total="state.totalItems.value"
        />
        <SiteLinkPicker
            v-if="canEdit"
            class="partner-sites__add"
            :partner-id="partnerId"
            @pick="link(String($event.siteId))"
        />
        <MvModal
            v-if="unlinking"
            :title="t('partners.sites.unlinkTitle')"
            :close-label="t('partners.structure.close')"
            @close="unlinking = null"
        >
            <p>{{ t('partners.sites.unlinkConfirm', { name: unlinking.name }) }}</p>
            <div class="partner-sites__actions">
                <MvButton variant="secondary" native-type="button" @click="unlinking = null">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="button" @click="confirmUnlink">{{
                    t('partners.sites.remove')
                }}</MvButton>
            </div>
        </MvModal>
    </MvPanel>
</template>

<style scoped>
.partner-sites__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-sites__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.partner-sites__empty {
    color: var(--app-text-grey);
    font-size: 13px;
}

.partner-sites__add {
    margin-top: 16px;
}

.partner-sites__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
