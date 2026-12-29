import { SpecialTermsSignedPaperResolver } from './special-terms-signed-paper.resolver';
import { specialTermsSignedPaperSchema } from './special-terms-signed-paper.schema';
import { SpecialTermsSignedPaperService } from './special-terms-signed-paper.service';

export const SPECIAL_TERMS_SIGNED_PAPER_PARTS = {
    resolvers: [SpecialTermsSignedPaperResolver],
    schema: specialTermsSignedPaperSchema,
    providers: [SpecialTermsSignedPaperService],
};
