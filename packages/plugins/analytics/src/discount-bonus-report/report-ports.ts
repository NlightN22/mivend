import { Injectable } from '@nestjs/common';

import type { DiscountFigureSource, ReportPartnerSource } from './discount-bonus-report.types';

@Injectable()
export class DiscountFigurePort {
    private source: DiscountFigureSource | null = null;

    register(source: DiscountFigureSource): void {
        this.source = source;
    }

    current(): DiscountFigureSource | null {
        return this.source;
    }
}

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
