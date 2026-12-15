import type en from '../en/commercialTerms';

export default {
    commercialTerms: {
        title: 'Мои условия',
        subtitle: 'Особые условия и акции, доступные вашей компании.',
        empty: 'Для вашей компании пока нет особых условий и акций.',
        failed: 'Не удалось загрузить условия. Попробуйте позже.',
        untitled: { 'special-terms': 'Условия {number}', marketing: 'Акция {number}' },
        kind: { 'special-terms': 'Особые условия', marketing: 'Акция' },
        finalPercent: 'Скидка {percent}% от прайс-листа',
        fixedPrice: '{price} за единицу',
        percent: 'Скидка {percent}%',
        upToPercent: 'Скидка до {percent}%',
        ladderHint: 'Зависит от объёма группы товаров в одном заказе:',
        ladderStep: 'от {from}: {percent}%',
        productGroup: 'Группа товаров',
        allProducts: 'Все товары',
        period: 'Действуют',
        number: 'Номер',
        status: {
            active: 'Действуют',
            upcoming: 'Скоро начнут действовать',
            ended: 'Завершены',
            stopped: 'Остановлены досрочно',
        },
        stoppedAt: 'Остановлено',
    },
} satisfies typeof en;
