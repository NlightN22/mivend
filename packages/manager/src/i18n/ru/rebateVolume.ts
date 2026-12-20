import type en from '../en/rebateVolume';

export default {
    scaleLegend: 'Шкала по весу отгрузки',
    scaleHint:
        'Каждая ступень начинается с целого числа килограммов, отгруженных за вычетом возвратов. Её ставка - процент от всего оборота в {currency}.',
    threshold: 'От, кг',
    scaleFrom: 'Вес от',
    shipped: 'Отгружено за вычетом возвратов: {volume}',
    settlement: 'Отгруженный вес',
    unweighed: 'Часть не учтена: товары без веса на {amount}',
} satisfies typeof en;
