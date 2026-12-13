package domain

import "time"

const (
	AdjustmentStatusCalculated     = "calculated"
	AdjustmentStatusNotApplicable  = "not_applicable"
	AdjustmentStatusMissingIndexes = "missing_indexes"
)

type AdjustmentDetail struct {
	Status          string
	ExpectedPeriods []time.Time
	MissingPeriods  []time.Time
	UsedIndexes     []InflationIndex
	UsedFallback    bool
}

type AdjustmentSuggestion struct {
	Percentage float64
	Detail     AdjustmentDetail
}
