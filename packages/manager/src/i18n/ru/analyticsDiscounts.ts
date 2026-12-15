import type en from '../en/analyticsDiscounts';

const discounts: typeof en = {
    searchPlaceholder: 'Поиск по названию…',
    notSpecified: 'Не указано',
    total: 'Итого',
    dimension: 'Разрез',
    dimensions: { BRAND: 'Производитель', COUNTERPARTY: 'Контрагент', PARTNER: 'Партнёр' },
    columns: {
        title: 'Название',
        revenueNet: 'Чистая выручка',
        discount: 'Скидки',
        discountShare: 'Скидки, % от выручки',
        retroBonus: 'Ретробонус',
        retroBonusShare: 'Ретробонус, % от выручки',
    },
    filters: {
        customer: 'Контрагент',
        manufacturer: 'Производитель',
        partner: 'Партнёр',
    },
    basis: 'Чистая выручка без НДС за вычетом возвратов, по дате документа. Доли — процент от чистой выручки; итог — сумма строк с учётом фильтров.',
    discountsNotConfigured: 'Колонки скидок появятся, когда будут подключены данные о скидках.',
    discountsUnavailable: 'Скидки сейчас не удалось загрузить; остальные колонки показаны.',
    otherCurrency:
        'Строк в другой валюте не учтено: {count}. В них нет ретробонуса, и их нельзя складывать с остальными.',
    limited: 'В расчёт входят только контрагенты, которые вам доступны.',
    empty: 'За этот период продаж нет.',
    invalidPeriod: 'Дата окончания раньше даты начала.',
    loadFailedTitle: 'Не удалось загрузить отчёт',
    loadFailedMessage: 'Проверьте соединение и попробуйте снова.',
    states: {
        NOT_CONFIGURED: 'Сервис аналитики на этом сервере не настроен.',
        TOO_LARGE: 'Слишком много контрагентов или строк для расчёта. Сузьте фильтры или период.',
        UNAVAILABLE: 'Сервис аналитики сейчас недоступен. Попробуйте позже.',
    },
};

export default discounts;
