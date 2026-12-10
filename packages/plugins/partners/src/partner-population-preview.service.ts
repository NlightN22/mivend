import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { clampSkip } from 'shared';

import {
    buildPopulation,
    DEFAULT_SIZE_LIMIT,
    type PopulationComponent,
    type PopulationFlag,
} from './partner-population';
import { splitByCap } from './partner-population-plan';
import {
    PartnerPopulationReaderService,
    type WithoutTaxIdSample,
} from './partner-population-reader.service';
import { PartnerScopeService } from './partner-scope.service';

const PAGE_CEILING = 200;
const BUCKETS: Array<{ label: string; max: number }> = [
    { label: '1', max: 1 },
    { label: '2', max: 2 },
    { label: '3-5', max: 5 },
    { label: '6-20', max: 20 },
    { label: '21+', max: Infinity },
];
const FLAGS: PopulationFlag[] = [
    'head-missing',
    'head-other-tax-id',
    'tax-id-placeholder',
    'same-tax-id-other-registration',
    'oversized',
];

export interface PopulationPreviewOptions {
    groupErpId: string;
    sizeLimit?: number | null;
    take?: number | null;
    skip?: number | null;
}

export interface PopulationSample {
    partnerKey: number;
    partnerName: string;
    flag: PopulationFlag;
    counterpartyId: number | null;
    size: number;
}

export interface PopulationLargest {
    partnerKey: number;
    name: string;
    size: number;
    status: string;
    responsibleManagerId: string | null;
    reasons: PopulationFlag[];
}

export interface PopulationPreview {
    counterparties: number;
    alreadyLinked: number;
    withoutValidTaxId: number;
    withoutValidTaxIdSamples: WithoutTaxIdSample[];
    partnersToCreate: number;
    tooLarge: number;
    writable: number;
    singles: number;
    sizeBuckets: Array<{ label: string; count: number }>;
    reasonCounts: Array<{ flag: PopulationFlag; count: number }>;
    samples: { items: PopulationSample[]; totalItems: number };
    largest: { items: PopulationLargest[]; totalItems: number };
}

// Dry run only: reasons are informational, every component is written later.
@Injectable()
export class PartnerPopulationPreviewService {
    constructor(
        private readonly reader: PartnerPopulationReaderService,
        private readonly scopes: PartnerScopeService,
    ) {}

    async preview(
        ctx: RequestContext,
        options: PopulationPreviewOptions,
    ): Promise<PopulationPreview> {
        await this.scopes.assertWholeCompany(ctx);
        const { counterparties, alreadyLinked, withoutValidTaxId, withoutValidTaxIdSamples } =
            await this.reader.read(ctx, options.groupErpId);
        const sizeLimit = Math.max(options.sizeLimit ?? DEFAULT_SIZE_LIMIT, 1);
        const components = buildPopulation(counterparties, sizeLimit);
        const take = Math.min(Math.max(options.take ?? 50, 0), PAGE_CEILING);
        const skip = clampSkip(options.skip ?? undefined);
        const { tooLarge } = splitByCap(components);
        const reviews = components.flatMap(c => samples(c));
        const largest = [...components].sort(
            (a, b) => b.memberIds.length - a.memberIds.length || a.key - b.key,
        );
        return {
            counterparties: counterparties.length,
            alreadyLinked,
            withoutValidTaxId,
            withoutValidTaxIdSamples,
            partnersToCreate: components.length,
            tooLarge,
            writable: components.length - tooLarge,
            singles: components.filter(c => c.memberIds.length === 1).length,
            sizeBuckets: BUCKETS.map((bucket, i) => ({
                label: bucket.label,
                count: components.filter(c => {
                    const size = c.memberIds.length;
                    return size <= bucket.max && size > (BUCKETS[i - 1]?.max ?? 0);
                }).length,
            })),
            reasonCounts: FLAGS.map(flag => ({
                flag,
                count: reviews.filter(r => r.flag === flag).length,
            })),
            samples: { items: reviews.slice(skip, skip + take), totalItems: reviews.length },
            largest: {
                items: largest.slice(skip, skip + take).map(c => ({
                    partnerKey: c.key,
                    name: c.name,
                    size: c.memberIds.length,
                    status: c.status,
                    responsibleManagerId: c.responsibleManagerId,
                    reasons: [...new Set(c.reviews.map(r => r.flag))].sort(),
                })),
                totalItems: largest.length,
            },
        };
    }
}

function samples(component: PopulationComponent): PopulationSample[] {
    return component.reviews.map(review => ({
        partnerKey: component.key,
        partnerName: component.name,
        flag: review.flag,
        counterpartyId: review.counterpartyId,
        size: component.memberIds.length,
    }));
}
