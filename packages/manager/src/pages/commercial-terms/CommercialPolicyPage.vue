<script setup lang="ts">
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';
import PolicyHelp from '../../components/settings/policies/PolicyHelp.vue';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvButton, MvErrorState, MvNotice } from '@mivend/ui-kit';
import {
    fetchPolicyCard,
    publishPolicy,
    retirePolicy,
    type PolicyCard,
} from '../../api/commercialPolicies';
import PolicyFormView from '../../components/settings/policies/PolicyForm.vue';
import PolicyVersionSummary from '../../components/settings/policies/PolicyVersionSummary.vue';
import { blankPolicyForm, formOfVersion, type PolicyKind } from '../../utils/commercialPolicyForm';

const route = useRoute();
const router = useRouter();
const { t } = useI18n();

const kind = computed(() => route.meta.policyKind as PolicyKind);
const listPath = computed(() => `/commercial-terms/${route.meta.policyPath as string}`);
const uuid = computed(() => (route.params.uuid as string | undefined) ?? null);
const card = ref<PolicyCard | null>(null);
const loading = ref(uuid.value !== null);
const failed = ref(false);
const failure = ref('');
const editing = ref(uuid.value === null);
const confirming = ref<'publish' | 'retire' | null>(null);
const busy = ref(false);

const draft = computed(() => card.value?.versions.find(v => v.status === 'draft'));
const published = computed(() => card.value?.versions.find(v => v.status === 'published'));
// A new version starts from the draft, else from the latest version.
const source = computed(() => draft.value ?? card.value?.versions[0]);
const initial = computed(() => (source.value ? formOfVersion(source.value) : blankPolicyForm()));

async function load(): Promise<void> {
    if (!uuid.value) return;
    failed.value = false;
    try {
        card.value = await fetchPolicyCard(uuid.value);
        failed.value = card.value === null;
    } catch (e) {
        failed.value = true;
        console.warn('[commercial-policies] could not load the policy:', e);
    } finally {
        loading.value = false;
    }
}

async function saved(id: string): Promise<void> {
    if (!uuid.value) {
        await router.replace(`${listPath.value}/${id}`);
        return;
    }
    editing.value = false;
    await load();
}

async function confirm(): Promise<void> {
    const action = confirming.value;
    if (!action || !uuid.value) return;
    busy.value = true;
    failure.value = '';
    try {
        if (action === 'publish') await publishPolicy(uuid.value, draft.value!.revision);
        else await retirePolicy(uuid.value);
    } catch (e) {
        failure.value = t('commercialPolicies.error.generic');
        console.warn(`[commercial-policies] could not ${action}:`, e);
    } finally {
        busy.value = false;
        confirming.value = null;
        await load();
    }
}

function cancel(): void {
    if (uuid.value) editing.value = false;
    else void router.push(listPath.value);
}

onMounted(load);
</script>

<template>
    <div class="policy-page">
        <CommercialTermsTabs />
        <p>
            <RouterLink :to="listPath">{{ t('commercialPolicies.back') }}</RouterLink>
        </p>
        <h1 class="policy-page__title">
            {{
                card
                    ? `${t(`commercialPolicies.card.${kind}`)} № ${card.number}`
                    : t(`commercialPolicies.create.${kind}`)
            }}
            <PolicyHelp :kind="kind" />
        </h1>
        <MvErrorState
            v-if="failed"
            :title="t('commercialPolicies.loadFailedTitle')"
            :message="t('commercialPolicies.loadFailedMessage')"
            :retry-label="t('common.retry')"
            @retry="load"
        />
        <template v-else-if="!loading">
            <MvNotice v-if="failure" variant="error">{{ failure }}</MvNotice>
            <PolicyFormView
                v-if="editing"
                :kind="kind"
                :initial="initial"
                :uuid="uuid"
                :revision="draft?.revision ?? null"
                @saved="saved"
                @cancel="cancel"
            />
            <template v-else>
                <div class="policy-page__actions">
                    <MvButton
                        native-type="button"
                        data-testid="policy-edit"
                        @click="editing = true"
                    >
                        {{
                            draft
                                ? t('commercialPolicies.actions.editDraft')
                                : t('commercialPolicies.actions.newVersion')
                        }}
                    </MvButton>
                    <MvButton
                        v-if="draft"
                        variant="secondary"
                        native-type="button"
                        data-testid="policy-publish"
                        @click="confirming = 'publish'"
                        >{{ t('commercialPolicies.actions.publish') }}</MvButton
                    >
                    <MvButton
                        v-if="published"
                        variant="secondary"
                        native-type="button"
                        data-testid="policy-retire"
                        @click="confirming = 'retire'"
                        >{{ t('commercialPolicies.actions.retire') }}</MvButton
                    >
                </div>
                <MvNotice v-if="confirming" variant="warning" data-testid="policy-confirm">
                    {{ t(`commercialPolicies.confirm.${confirming}`) }}
                    <div class="policy-page__actions">
                        <MvButton native-type="button" :loading="busy" @click="confirm">{{
                            t('commercialPolicies.actions.confirm')
                        }}</MvButton>
                        <MvButton
                            variant="secondary"
                            native-type="button"
                            @click="confirming = null"
                            >{{ t('commercialPolicies.actions.cancel') }}</MvButton
                        >
                    </div>
                </MvNotice>
                <PolicyVersionSummary
                    v-for="v in card?.versions ?? []"
                    :key="v.uuid"
                    :version="v"
                />
            </template>
        </template>
    </div>
</template>

<style scoped>
.policy-page {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.policy-page p,
.policy-page__title {
    margin: 0;
}

.policy-page__title {
    font-size: 24px;
    letter-spacing: -0.03em;
}

.policy-page__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
}
</style>
