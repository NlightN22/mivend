import { createObjectStore, OBJECT_STORE } from 'shared';

import { SpecialTermsFormController } from './special-terms-form.controller';
import { SpecialTermsFormResolver } from './special-terms-form.resolver';
import { specialTermsFormSchema } from './special-terms-form.schema';
import { SpecialTermsFormService } from './special-terms-form.service';

export const SPECIAL_TERMS_FORM_PARTS = {
    controllers: [SpecialTermsFormController],
    resolvers: [SpecialTermsFormResolver],
    schema: specialTermsFormSchema,
    providers: [
        SpecialTermsFormService,
        { provide: OBJECT_STORE, useFactory: () => createObjectStore() },
    ],
};
