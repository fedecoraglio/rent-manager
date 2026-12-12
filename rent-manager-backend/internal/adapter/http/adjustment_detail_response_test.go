package http

import (
	"encoding/json"
	"testing"
	"time"

	"rent-manager-backend/internal/core/domain"
)

func TestAdjustmentDetailResponseExplainsFallbackInCalendarOrder(t *testing.T) {
	month := func(month time.Month) time.Time { return time.Date(2026, month, 1, 0, 0, 0, 0, time.UTC) }
	result := newRentPaymentSuggestionResponse(&domain.RentPaymentSuggestion{
		SuggestedAdjustmentPercentage: 3.02,
		AdjustmentDetail: domain.AdjustmentDetail{
			Status: domain.AdjustmentStatusCalculated, UsedFallback: true,
			ExpectedPeriods: []time.Time{month(time.November), month(time.December)},
			MissingPeriods:  []time.Time{month(time.December)},
			UsedIndexes:     []domain.InflationIndex{{Period: month(time.November), Percentage: 2}, {Period: month(time.October), Percentage: 1}},
		},
	})
	payload, err := json.Marshal(result.AdjustmentDetail)
	if err != nil {
		t.Fatal(err)
	}
	want := `{"status":"calculated","expected_periods":["2026-11","2026-12"],"missing_periods":["2026-12"],"used_indexes":[{"period":"2026-10","percentage":1},{"period":"2026-11","percentage":2}],"used_fallback":true}`
	if string(payload) != want || result.SuggestedAdjustmentPercentage != 3.02 {
		t.Fatalf("unexpected result %+v, detail %s", result, payload)
	}
}

func TestStoredScheduleDoesNotInventAdjustmentDetails(t *testing.T) {
	stored := newRentPaymentScheduleItemResponse(domain.RentPaymentScheduleItem{RentPaymentID: 8, AppliedAdjustmentPercentage: 2})
	if stored.AdjustmentDetail != nil || stored.SuggestedAdjustmentPercentage != 0 || stored.AppliedAdjustmentPercentage != 2 {
		t.Fatalf("unexpected stored schedule: %+v", stored)
	}
}
