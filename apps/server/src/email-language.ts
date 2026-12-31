import { FileBasedTemplateLoader } from '@vendure/email-plugin';
import {
    SITE_FALLBACK_LANGUAGE,
    SITE_LANGUAGES,
    defaultSiteLanguage,
    resolveSiteLanguage,
    supportedSiteLanguage,
    type SiteLanguage,
} from '@mivend/plugin-site-language';

export const EMAIL_LANGUAGES = SITE_LANGUAGES;
export type EmailLanguage = SiteLanguage;

export const defaultEmailLanguage = defaultSiteLanguage;
export const resolveEmailLanguage = resolveSiteLanguage;

export class LanguageTemplateLoader extends FileBasedTemplateLoader {
    override loadTemplate(
        ...[injector, ctx, input]: Parameters<FileBasedTemplateLoader['loadTemplate']>
    ): Promise<string> {
        const language =
            supportedSiteLanguage(String(input.templateVars.emailLanguage)) ??
            SITE_FALLBACK_LANGUAGE;
        const templateName = input.templateName.replace(/\.hbs$/, `.${language}.hbs`);
        return super.loadTemplate(injector, ctx, { ...input, templateName });
    }
}
