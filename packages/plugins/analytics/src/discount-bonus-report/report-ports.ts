import { Injectable } from '@nestjs/common';

import type { ReportPartnerSource } from './discount-bonus-report.types';

@Injectable()
export class ReportPartnerPort {
    private source: ReportPartnerSource | null = null;

    register(source: ReportPartnerSource): void {
        this.source = source;
    }

    current(): ReportPartnerSource | null {
        return this.source;
    }
}
