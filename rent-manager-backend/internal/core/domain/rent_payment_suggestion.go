package domain

import "time"

type RentPaymentSuggestion struct {
	InterestCalculationType       string
	RentalContractID              int64
	Period                        time.Time
	DueDate                       time.Time
	PaymentDate                   time.Time
	BaseAmount                    float64
	SuggestedAdjustmentPercentage float64
	SuggestedAdjustmentAmount     float64
	AdjustmentDetail              AdjustmentDetail
	SuggestedInterestAmount       float64
	SuggestedTotalAmount          float64
}
