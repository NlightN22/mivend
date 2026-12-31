<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useAuthStore } from '../../stores/auth';
import { useActingMode } from '../../composables/useActingMode';
import { useDemoMode } from '../../composables/useDemoMode';
import { endAllSessions } from '../../api/sessions';
import AccountSidebar from './AccountSidebar.vue';
import SettingsSecurity from './SettingsSecurity.vue';
import SettingsTwoFactor from './SettingsTwoFactor.vue';
import SettingsProfile from './SettingsProfile.vue';
import SettingsPreferences from './SettingsPreferences.vue';
import SettingsMarketingConsent from './SettingsMarketingConsent.vue';

const authStore = useAuthStore();
const { demoAllowed } = useDemoMode();
const acting = useActingMode();

async function signOutAll() {
    // Ends every session including this one; logout() sets the local mv_logged_out guard.
    await endAllSessions();
    await authStore.logout();
    window.location.href = '/login';
}
</script>

<template>
    <div class="set-page">
        <AccountSidebar />

        <section class="set-content">
            <div class="set-head">
                <div>
                    <h1 class="set-title">
                        {{ $t('settings.title') }}<GlossaryHint term="accountSettings" />
                    </h1>
                    <p class="set-subtitle">
                        {{ $t('settings.subtitle') }}
                    </p>
                </div>
            </div>

            <div class="set-notice">
                <span>ℹ️</span>
                <div>
                    <strong>{{ $t('settings.noticeTitle') }}</strong>
                    {{ $t(demoAllowed ? 'settings.noticeText' : 'settings.noticeTextNoEmployees') }}
                </div>
            </div>

            <SettingsProfile />
            <SettingsPreferences />
            <template v-if="!acting.isActing.value">
                <SettingsMarketingConsent />

                <SettingsSecurity />
                <SettingsTwoFactor />
            </template>

            <div v-if="!acting.isActing.value" class="set-block set-block--danger">
                <div class="set-block__head">
                    <div>
                        <h2 class="set-block__title">{{ $t('settings.signOut.title') }}</h2>
                        <div class="set-block__sub">
                            {{
                                $t(
                                    demoAllowed
                                        ? 'settings.signOut.sub'
                                        : 'settings.signOut.subNoEmployees',
                                )
                            }}
                        </div>
                    </div>
                    <button class="set-btn set-btn--danger" @click="signOutAll">
                        {{ $t('settings.signOut.everywhere') }}
                    </button>
                </div>
            </div>
        </section>
    </div>
</template>

<style scoped src="./SettingsPage.css"></style>
