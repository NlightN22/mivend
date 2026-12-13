import type en from '../en/commercialTerms';

export default {
    commercialTerms: {
        title: 'Мои условия',
        subtitle: 'Особые условия, которые менеджер согласовал для вашей компании.',
        empty: 'Для вашей компании пока не согласовано особых условий.',
        failed: 'Не удалось загрузить условия. Попробуйте позже.',
        untitled: 'Условия {number}',
        percent: 'Скидка {percent}%',
        productGroup: 'Группа товаров',
        allProducts: 'Все товары',
        period: 'Действуют',
        number: 'Номер',
        status: { active: 'Действуют', upcoming: 'Скоро начнут действовать', ended: 'Завершены' },
    },
} satisfies typeof en;
