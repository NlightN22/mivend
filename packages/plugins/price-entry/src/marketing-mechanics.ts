import type { LadderScale } from '@mivend/plugin-rebate';

import type { ActivityMechanic } from './marketing-activity.entity';
import type { BundleMechanic, GiftMechanic } from './quantity-mechanic';

export function mechanicsOf(
    gift: GiftMechanic | null | undefined,
    bundle: BundleMechanic | null | undefined,
    ladder: LadderScale | null,
): ActivityMechanic[] {
    if (gift) return [{ type: 'gift', ...gift }];
    if (bundle) return [{ type: 'bundle', ...bundle }];
    return ladder ? [{ type: 'volume-threshold', ...ladder }] : [];
}
