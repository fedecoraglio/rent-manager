package http

import "rent-manager-backend/internal/core/domain"

type rentPaymentSuggestionResponse struct {
	InterestCalculationType       string                    `json:"interest_calculation_type"`
	RentalContractID              int64                     `json:"rental_contract_id"`
	Period                        string                    `json:"period"`
	DueDate                       string                    `json:"due_date"`
	PaymentDate                   string                    `json:"payment_date"`
	BaseAmount                    float64                   `json:"base_amount"`
	SuggestedAdjustmentPercentage float64                   `json:"suggested_adjustment_percentage"`
	SuggestedAdjustmentAmount     float64                   `json:"suggested_adjustment_amount"`
	AdjustmentDetail              *adjustmentDetailResponse `json:"adjustment_detail"`
	SuggestedInterestAmount       float64                   `json:"suggested_interest_amount"`
	SuggestedTotalAmount          float64                   `json:"suggested_total_amount"`
}

func newRentPaymentSuggestionResponse(
	suggestion *domain.RentPaymentSuggestion,
) rentPaymentSuggestionResponse {
	return rentPaymentSuggestionResponse{
		InterestCalculationType:       suggestion.InterestCalculationType,
		RentalContractID:              suggestion.RentalContractID,
		Period:                        suggestion.Period.Format("2006-01"),
		DueDate:                       suggestion.DueDate.Format("2006-01-02"),
		PaymentDate:                   suggestion.PaymentDate.Format("2006-01-02"),
		BaseAmount:                    suggestion.BaseAmount,
		SuggestedAdjustmentPercentage: suggestion.SuggestedAdjustmentPercentage,
		SuggestedAdjustmentAmount:     suggestion.SuggestedAdjustmentAmount,
		AdjustmentDetail:              newAdjustmentDetailResponse(&suggestion.AdjustmentDetail),
		SuggestedInterestAmount:       suggestion.SuggestedInterestAmount,
		SuggestedTotalAmount:          suggestion.SuggestedTotalAmount,
	}
}
