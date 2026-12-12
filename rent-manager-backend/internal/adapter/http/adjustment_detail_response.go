package http

import (
	"sort"
	"time"

	"rent-manager-backend/internal/core/domain"
)

type adjustmentIndexResponse struct {
	Period     string  `json:"period"`
	Percentage float64 `json:"percentage"`
}

type adjustmentDetailResponse struct {
	Status          string                    `json:"status"`
	ExpectedPeriods []string                  `json:"expected_periods"`
	MissingPeriods  []string                  `json:"missing_periods"`
	UsedIndexes     []adjustmentIndexResponse `json:"used_indexes"`
	UsedFallback    bool                      `json:"used_fallback"`
}

func newAdjustmentDetailResponse(detail *domain.AdjustmentDetail) *adjustmentDetailResponse {
	if detail == nil {
		return nil
	}

	used := make([]adjustmentIndexResponse, 0, len(detail.UsedIndexes))
	for _, index := range detail.UsedIndexes {
		used = append(used, adjustmentIndexResponse{
			Period:     index.Period.Format("2006-01"),
			Percentage: index.Percentage,
		})
	}
	sort.SliceStable(used, func(i, j int) bool { return used[i].Period < used[j].Period })

	return &adjustmentDetailResponse{
		Status:          detail.Status,
		ExpectedPeriods: formatAdjustmentPeriods(detail.ExpectedPeriods),
		MissingPeriods:  formatAdjustmentPeriods(detail.MissingPeriods),
		UsedIndexes:     used,
		UsedFallback:    detail.UsedFallback,
	}
}

func formatAdjustmentPeriods(periods []time.Time) []string {
	formatted := make([]string, 0, len(periods))
	for _, period := range periods {
		formatted = append(formatted, period.Format("2006-01"))
	}
	return formatted
}
