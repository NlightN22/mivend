import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { RebateTemplateRules } from './rebate-agreement-validate';

export interface CatalogTemplate {
    key: string;
    version: number;
    nameKey: string;
    definition: RebateTemplateRules;
}

// Code-owned catalog: a published version is immutable, a change is a new version row; the turnover rebate and the mass turnover program.
export const REBATE_TEMPLATES: CatalogTemplate[] = [
    {
        key: 'rebate-turnover',
        version: 1,
        nameKey: 'rebate.template.turnover',
        definition: {
            metrics: ['turnover'],
            intervals: ['month', 'quarter', 'half-year', 'year', 'end'],
        },
    },
    {
        key: 'rebate-program-turnover',
        version: 1,
        nameKey: 'rebate.template.programTurnover',
        definition: {
            kind: 'program',
            metrics: ['turnover'],
            intervals: ['month', 'quarter', 'half-year', 'year', 'end'],
            goalKinds: ['threshold'],
            budgetPolicies: ['stop', 'cut-proportionally', 'forecast-only'],
            joiningModes: ['manager'],
        },
    },
];

@Injectable()
export class RebateTemplateCatalog implements OnApplicationBootstrap {
    constructor(private readonly connection: TransactionalConnection) {}

    async onApplicationBootstrap(): Promise<void> {
        const ctx = RequestContext.empty();
        for (const t of REBATE_TEMPLATES) {
            await ctxQuery(
                this.connection,
                ctx,
                `INSERT INTO rebate_template (uuid, key, version, "nameKey", definition, status)
                 VALUES (gen_random_uuid(), $1, $2, $3, $4, 'published') ON CONFLICT (key, version) DO NOTHING`,
                [t.key, t.version, t.nameKey, JSON.stringify(t.definition)],
            );
        }
    }
}
