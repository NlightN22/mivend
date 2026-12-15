import { describe, expect, it } from 'vitest';
import { Injector } from '@vendure/core';
import { createEmailHandlers, mailsActingProfile } from '../../email-handlers';
import { emailSourceConfigFromEnv } from '../../email-source';

const CONFIG = emailSourceConfigFromEnv(
    { SITE_NAME: 'Site A', STOREFRONT_PUBLIC_URL: 'https://shop.example.com' },
    'no-reply@example.com',
);
const URLS = { staff: 'https://sales.example.com/x', customer: 'https://shop.example.com/x' };
const PROFILE = 'acting-12@acting.invalid';

describe('account mail for the technical acting profile', () => {
    it('recognises the profile address by its domain, in any field and case', () => {
        expect(mailsActingProfile({ user: { identifier: PROFILE } })).toBe(true);
        expect(mailsActingProfile({ emailAddress: 'ACTING-1@Acting.Invalid' })).toBe(true);
        expect(mailsActingProfile({ oldEmailAddress: PROFILE })).toBe(true);
        expect(mailsActingProfile({ user: { identifier: 'buyer@example.org' } })).toBe(false);
        expect(mailsActingProfile({})).toBe(false);
    });

    it.each([
        'password-reset',
        'email-verification',
        'email-address-change',
        'two-factor-enabled',
        'two-factor-changed',
        'two-factor-recovery',
        'two-factor-recovery-completed',
        'new-device-sign-in',
    ])('%s composes a mail for a real address and none for the profile', async type => {
        const handler = createEmailHandlers(URLS, URLS, 'en', CONFIG)?.find(
            h => h.type === type,
        ) as unknown as {
            handle: (e: unknown, g: unknown, i: Injector) => Promise<unknown>;
        };
        const injector = {
            get: () => ({ getRepository: () => ({ exists: async () => false }) }),
        } as unknown as Injector;
        const ctx = {
            channel: { code: 'default' },
            languageCode: 'en',
            apiType: 'shop',
            req: { query: {}, headers: {} },
            serialize: () => ({}),
        };
        const send = (identifier: string): Promise<unknown> => {
            const method = {
                identifier,
                pendingIdentifier: identifier,
                passwordResetToken: 't',
                verificationToken: 't',
                identifierChangeToken: 't',
            };
            const user = {
                id: 1,
                identifier,
                authenticationMethods: [],
                getNativeAuthenticationMethod: () => method,
            };
            return handler.handle(
                { ctx, user, token: 't', deviceLabel: 'd', signedInAt: new Date() },
                { siteName: 'Site A' },
                injector,
            );
        };
        expect(await send('buyer@example.org')).toBeDefined();
        expect(await send(PROFILE)).toBeUndefined();
    });
});
