import { Injectable } from '@nestjs/common';
import { RequestContext, UserInputError } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { MechanismTemplateReadService, type PublishedTemplate } from '@mivend/plugin-rebate';

import {
    applyLadder,
    applyRules,
    benefitTypesOf,
    isUsable,
    type TemplatedInput,
    type TemplatedKind,
} from './document-template-rules';
import type { DocumentTemplateRef } from './document-template-values';

const SUPER_ADMIN_ROLE = '__super_admin_role__';

export interface OfferedTemplate extends PublishedTemplate {
    benefitTypes: string[];
}

export interface DocumentTemplateOptions {
    // True as soon as any template is published for the kind: a document then cannot be filed without one.
    required: boolean;
    templates: OfferedTemplate[];
}

@Injectable()
export class DocumentTemplateService {
    constructor(
        private readonly templates: MechanismTemplateReadService,
        private readonly accessScope: AccessScopeService,
    ) {}

    async options(ctx: RequestContext, kind: TemplatedKind): Promise<DocumentTemplateOptions> {
        const published = await this.templates.published(ctx, kind);
        const { roleCodes } = await this.accessScope.getActorIdentity(ctx);
        const mayUse = (roles: string[]): boolean =>
            roles.length === 0 ||
            roleCodes.includes(SUPER_ADMIN_ROLE) ||
            roles.some(role => roleCodes.includes(role));
        return {
            required: published.length > 0,
            templates: published
                .filter(t => mayUse(t.allowedRoles))
                .filter(t => isUsable(kind, t.mechanics, t.fieldRules))
                .map(t => ({
                    ...t,
                    benefitTypes: benefitTypesOf(kind, t.mechanics, t.fieldRules),
                })),
        };
    }

    // The input with the template's defaults and the version it was checked against; refuses what breaks a rule.
    async apply<T extends TemplatedInput & { templateUuid?: string | null }>(
        ctx: RequestContext,
        kind: TemplatedKind,
        input: T,
        mode: 'draft' | 'submit',
        hasScope = false,
    ): Promise<T & { template: DocumentTemplateRef | null }> {
        const { required, templates } = await this.options(ctx, kind);
        if (!input.templateUuid) {
            if (required && mode === 'submit') {
                throw new UserInputError('documentTemplate.CHOICE_REQUIRED');
            }
            return { ...input, template: null };
        }
        const chosen = templates.find(t => t.uuid === input.templateUuid);
        if (!chosen) throw new UserInputError('documentTemplate.UNAVAILABLE');
        const checked = applyRules(
            kind,
            chosen.mechanics,
            chosen.fieldRules,
            input,
            mode,
            hasScope,
        );
        const result =
            input.benefitType === 'ladder'
                ? applyLadder(chosen.ladder, chosen.fieldRules, checked.input)
                : { input: checked.input, issues: [] };
        const issues = [...checked.issues, ...result.issues];
        if (issues.length > 0) {
            const list = issues.map(i => `${i.code}:${i.field}`).join(',');
            throw new UserInputError(`documentTemplate.INVALID ${list}`);
        }
        const { uuid, key, number, version, name } = chosen;
        return { ...result.input, template: { uuid, key, number, version, name } };
    }
}
