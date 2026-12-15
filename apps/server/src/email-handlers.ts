import { EmailPluginOptions } from '@vendure/email-plugin';
import { ACTING_PROFILE_DOMAIN } from '@mivend/plugin-acting-session';
import {
    createEmailAddressChangeHandler,
    createEmailChangeNoticeHandler,
    createEmailConfirmationHandler,
    createEmailVerificationHandler,
} from './account-email-handlers';
import { EmailLanguage } from './email-language';
import { EmailSourceConfig } from './email-source';
import { createNewDeviceSignInHandler } from './new-device-email-handler';
import { PasswordResetUrls, createPasswordResetHandler } from './password-reset-handler';
import { createTwoFactorEmailHandlers } from './two-factor-email-handlers';

const addressesOf = (event: unknown): string[] => {
    const e = event as {
        user?: { identifier?: string };
        emailAddress?: string;
        oldEmailAddress?: string;
    };
    return [e.user?.identifier, e.emailAddress, e.oldEmailAddress].filter(
        (a): a is string => typeof a === 'string',
    );
};

// The technical acting profile has no reachable mailbox; no account mail is ever composed for it.
export const mailsActingProfile = (event: unknown): boolean =>
    addressesOf(event).some(a => a.toLowerCase().endsWith(`@${ACTING_PROFILE_DOMAIN}`));

// urls holds the set-password pages, recoveryUrls the two-factor recovery pages, one base per audience.
export function createEmailHandlers(
    urls: PasswordResetUrls,
    recoveryUrls: PasswordResetUrls,
    fallback: EmailLanguage,
    sources: EmailSourceConfig,
): EmailPluginOptions['handlers'] {
    const handlers = [
        createEmailVerificationHandler(fallback, sources),
        createPasswordResetHandler(urls, fallback, sources),
        createEmailAddressChangeHandler(fallback, sources),
        createEmailConfirmationHandler(fallback, sources),
        createEmailChangeNoticeHandler(fallback, sources),
        ...createTwoFactorEmailHandlers(recoveryUrls, fallback, sources),
        createNewDeviceSignInHandler(fallback, sources),
    ];
    return handlers.map(h => h.filter(event => !mailsActingProfile(event)));
}
