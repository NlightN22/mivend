<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvErrorState } from '@mivend/ui-kit';
import { fetchProgramTemplates, type RebateProgramTemplate } from '../../api/rebateProgram';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import RebateProgramForm from '../../components/commercial-terms/RebateProgramForm.vue';

const { t } = useI18n();
const router = useRouter();
const templates = ref<RebateProgramTemplate[] | null>(null);
const failed = ref(false);

async function load(): Promise<void> {
    failed.value = false;
    try {
        templates.value = await fetchProgramTemplates();
    } catch (e) {
        failed.value = true;
        console.warn('[commercial-terms] could not load the program templates:', e);
    }
}
onMounted(load);
</script>

<template>
    <CommercialTermsShell term="rebateProgram" :title="t('commercialTerms.programs.newTitle')">
        <p>
            <RouterLink to="/commercial-terms/rebate-programs">{{
                t('commercialTerms.programs.back')
            }}</RouterLink>
        </p>
        <MvErrorState
            v-if="failed"
            :retry-label="t('common.retry')"
            :title="t('commercialTerms.programs.loadFailedTitle')"
            :message="t('commercialTerms.programs.loadFailedMessage')"
            @retry="load"
        />
        <RebateProgramForm
            v-else-if="templates"
            :templates="templates"
            :editing="null"
            @saved="router.replace(`/commercial-terms/rebate-programs/${$event}`)"
        />
    </CommercialTermsShell>
</template>
