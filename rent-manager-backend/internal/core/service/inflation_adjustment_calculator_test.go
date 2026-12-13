package service

import (
	"context"
	"reflect"
	"testing"
	"time"

	"rent-manager-backend/internal/core/domain"
	"rent-manager-backend/internal/core/port"
)

type adjustmentIndexRepository struct {
	port.InflationIndexRepository
	ranged, latest []domain.InflationIndex
	fallbackCalls  int
}

func (r *adjustmentIndexRepository) ListByPeriodRange(
	context.Context, time.Time, time.Time,
) ([]domain.InflationIndex, error) {
	return r.ranged, nil
}

func (r *adjustmentIndexRepository) ListLatestBeforePeriod(
	context.Context, time.Time, uint64,
) ([]domain.InflationIndex, error) {
	r.fallbackCalls++
	return r.latest, nil
}

func adjustmentMonth(year int, month time.Month) time.Time {
	return time.Date(year, month, 1, 0, 0, 0, 0, time.UTC)
}

func TestIPCAdjustmentDetails(t *testing.T) {
	sep := adjustmentMonth(2026, time.September)
	oct := adjustmentMonth(2026, time.October)
	nov := adjustmentMonth(2026, time.November)
	dec := adjustmentMonth(2026, time.December)
	jan := adjustmentMonth(2027, time.January)
	exact := []domain.InflationIndex{
		{Period: oct, Percentage: 2},
		{Period: nov, Percentage: 3},
		{Period: dec, Percentage: 4},
	}
	fallback := []domain.InflationIndex{
		{Period: nov, Percentage: 3},
		{Period: oct, Percentage: 2},
		{Period: sep, Percentage: 1},
	}
	contract := &domain.RentalContract{
		StartDate: oct, AdjustmentFrequencyMonths: 3,
		AdjustmentType: &domain.RentAdjustmentType{Code: rentAdjustmentTypeIPCArgentina},
	}

	for _, tc := range []struct {
		name           string
		period         time.Time
		ranged, latest []domain.InflationIndex
		status         string
		expected       []time.Time
		missing        []time.Time
		used           []domain.InflationIndex
		usedFallback   bool
		fallbackCalls  int
		percentage     float64
	}{
		{name: "expected window", period: jan, ranged: exact, status: domain.AdjustmentStatusCalculated,
			expected: []time.Time{oct, nov, dec}, used: exact, percentage: 9.26},
		{name: "last available window", period: jan, ranged: exact[:2], latest: fallback, status: domain.AdjustmentStatusCalculated,
			expected: []time.Time{oct, nov, dec}, missing: []time.Time{dec}, used: fallback, usedFallback: true, fallbackCalls: 1, percentage: 6.11},
		{name: "not enough indexes", period: jan, ranged: exact[:1], latest: exact[:1], status: domain.AdjustmentStatusMissingIndexes,
			expected: []time.Time{oct, nov, dec}, missing: []time.Time{nov, dec}, fallbackCalls: 1},
		{name: "non-adjustment period", period: nov, status: domain.AdjustmentStatusNotApplicable},
		{name: "confirmed zero percent", period: jan, ranged: []domain.InflationIndex{{Period: oct}, {Period: nov}, {Period: dec}},
			status: domain.AdjustmentStatusCalculated, expected: []time.Time{oct, nov, dec},
			used: []domain.InflationIndex{{Period: oct}, {Period: nov}, {Period: dec}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repository := &adjustmentIndexRepository{ranged: tc.ranged, latest: tc.latest}
			got, err := NewIPCInflationAdjustmentCalculator(repository).CalculateSuggestedAdjustment(context.Background(), contract, tc.period)
			if err != nil {
				t.Fatal(err)
			}
			want := &domain.AdjustmentSuggestion{Percentage: tc.percentage, Detail: domain.AdjustmentDetail{
				Status: tc.status, ExpectedPeriods: tc.expected, MissingPeriods: tc.missing,
				UsedIndexes: tc.used, UsedFallback: tc.usedFallback,
			}}
			if !reflect.DeepEqual(got, want) || repository.fallbackCalls != tc.fallbackCalls {
				t.Fatalf("got %+v and %d fallback calls; want %+v and %d", got, repository.fallbackCalls, want, tc.fallbackCalls)
			}
		})
	}
}
