import { useI18n } from 'vue-i18n';
import type { LadderValue } from '../utils/ladderForm';
import { useCurrency } from './useCurrency';

// "from 100 kg: 5%; from 500 kg: 10%"
export function useLadderText(): (ladder: LadderValue | null | undefined) => string {
    const { t, n } = useI18n();
    const { formatMinor } = useCurrency();
    return ladder =>
        (ladder?.steps ?? [])
            .map(s =>
                t('marketing.ladder.step', {
                    from:
                        ladder?.metric === 'amount'
                            ? formatMinor(s.threshold)
                            : t('marketing.ladder.kg', { value: n(s.threshold) }),
                    percent: s.percent,
                }),
            )
            .join('; ');
}
