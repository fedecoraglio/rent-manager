export type GuidedQuestionId = 'expiration' | 'late_payment' | 'handover';

export interface GuidedQuestion {
  id: GuidedQuestionId;
}

export const GUIDED_FIELDS = {
  expiration: ['endDate', 'notice'],
  late_payment: ['paymentWindow', 'penaltyRate', 'penaltyStart', 'penaltyBasis'],
  handover: ['vacancy', 'condition', 'painting', 'keys', 'clearance', 'handoverNotice'],
} as const;

export interface GuidedAnswer {
  schemaVersion: 1;
  questionId: GuidedQuestionId;
  status: 'answered' | 'partial' | 'not_found';
  details: Partial<Record<(typeof GUIDED_FIELDS)[GuidedQuestionId][number], string>>;
  sources: {
    field: string;
    filename?: string;
    clause?: string;
    page?: number;
    quote: string;
  }[];
}
