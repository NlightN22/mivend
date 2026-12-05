import { Injectable } from '@nestjs/common';

import { todayIso } from './date-rules';

// The one place that dates a territory change: it counts from today, writers never take a day from the caller.
@Injectable()
export class EffectiveDateService {
    today(): string {
        return todayIso();
    }
}
