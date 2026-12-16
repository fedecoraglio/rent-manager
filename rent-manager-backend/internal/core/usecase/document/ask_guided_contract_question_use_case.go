package document

import (
	"context"
	"rent-manager-backend/internal/core/domain"
	"rent-manager-backend/internal/core/port"
)

type AskGuidedContractQuestionUseCase struct {
	contracts port.RentalContractRepository
	documents port.DocumentGateway
}

func NewAskGuidedContractQuestionUseCase(contracts port.RentalContractRepository, documents port.DocumentGateway) *AskGuidedContractQuestionUseCase {
	return &AskGuidedContractQuestionUseCase{contracts: contracts, documents: documents}
}

func (uc *AskGuidedContractQuestionUseCase) Execute(ctx context.Context, id int64, questionID string) (*domain.GuidedContractAnswer, error) {
	found := false
	for _, question := range domain.GuidedContractQuestions() {
		if question.ID == questionID {
			found = true
			break
		}
	}
	if !found {
		return nil, domain.NewAppError(domain.ErrCodeInvalidData, "Unknown guided contract question")
	}
	scope, err := resolveDocumentScope(ctx, uc.contracts, id)
	if err != nil {
		return nil, err
	}
	return uc.documents.AskGuided(ctx, scope, questionID)
}
