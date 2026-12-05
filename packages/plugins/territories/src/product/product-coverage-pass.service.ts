import { Injectable, Logger } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

import { ControlRefreshService } from './control-refresh.service';
import { ProductSizeService } from './product-size.service';
import { ViolationDetectionService, type DetectionResult } from './violation-detection.service';

// The background pass: its steps are independent, one failing does not skip the others and still fails the run.
@Injectable()
export class ProductCoveragePassService {
    private readonly logger = new Logger('TerritoryProductCoverage');

    constructor(
        private readonly controls: ControlRefreshService,
        private readonly detection: ViolationDetectionService,
        private readonly size: ProductSizeService,
    ) {}

    async run(ctx: RequestContext): Promise<DetectionResult & { controlProducts: number }> {
        const failures: string[] = [];
        const step = async <T>(name: string, work: () => Promise<T>): Promise<T | undefined> => {
            try {
                return await work();
            } catch (error) {
                this.logger.error(`${name} failed: ${String(error)}`);
                failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
                return undefined;
            }
        };
        const controls = await step('control ranges', () => this.controls.runAll(ctx));
        const found = await step('violations', () => this.detection.runAll(ctx));
        await step('table size', () => this.size.measure(ctx));
        if (failures.length > 0) throw new Error(failures.join('; '));
        return {
            opened: found?.opened ?? 0,
            resolved: found?.resolved ?? 0,
            controlProducts: controls?.changedProducts ?? 0,
        };
    }
}
