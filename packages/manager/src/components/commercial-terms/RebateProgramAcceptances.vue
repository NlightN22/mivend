<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { RebateProgramAcceptance } from '../../api/rebateProgram';
import { formatDate } from '../../i18n/format';

defineProps<{
    acceptances: RebateProgramAcceptance[];
    partners: Record<string, { id: string | null; name: string }>;
    currentVersion: number;
}>();
const { t } = useI18n();
</script>

<template>
    <section class="program-acceptances" data-testid="program-acceptances">
        <h2>{{ t('commercialTerms.programs.acceptances.title') }}</h2>
        <p v-if="acceptances.length === 0">{{ t('commercialTerms.programs.acceptances.empty') }}</p>
        <ul v-else class="program-acceptances__list">
            <li
                v-for="a in acceptances"
                :key="a.uuid"
                class="program-acceptances__row"
                data-testid="program-acceptance"
            >
                <span class="program-acceptances__number">№ {{ a.number }}</span>
                <RouterLink
                    v-if="partners[a.partnerUuid]?.id"
                    :to="`/partners/${partners[a.partnerUuid].id}`"
                    >{{ partners[a.partnerUuid].name }}</RouterLink
                >
                <span v-else>{{ partners[a.partnerUuid]?.name ?? '—' }}</span>
                <MvStatusBadge
                    :variant="a.termsVersion === currentVersion ? 'success' : 'neutral'"
                    >{{
                        t('commercialTerms.programs.acceptances.version', {
                            version: a.termsVersion,
                        })
                    }}</MvStatusBadge
                >
                <span class="program-acceptances__meta">
                    {{
                        a.channel === 'client'
                            ? t('commercialTerms.programs.acceptances.byClient')
                            : t('commercialTerms.programs.acceptances.onBehalf', {
                                  name: a.acceptedByName,
                              })
                    }}
                    · {{ formatDate(a.acceptedAt) }}
                </span>
                <span v-if="a.note" class="program-acceptances__note">{{ a.note }}</span>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.program-acceptances__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.program-acceptances__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    padding: 8px 0;
}

.program-acceptances__meta,
.program-acceptances__note {
    font-size: 13px;
    color: var(--app-text-grey);
    overflow-wrap: anywhere;
}

.program-acceptances__note {
    flex-basis: 100%;
}
</style>
