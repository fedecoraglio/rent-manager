package rent_payment

import (
	"context"
	"errors"
	"testing"
	"time"

	"rent-manager-backend/internal/core/domain"
)

type scheduleAdjustmentCalculator struct {
	calculation *domain.RentPaymentCalculation
	err         error
}

func (c scheduleAdjustmentCalculator) Calculate(
	context.Context, *domain.RentalContract, time.Time, time.Time,
) (*domain.RentPaymentCalculation, error) {
	return c.calculation, c.err
}

func TestBuildPaymentScheduleWithoutUpcomingAdjustment(t *testing.T) {
	uc := NewGetRentPaymentScheduleUseCase(nil, nil, nil)
	contract := &domain.RentalContract{
		ID: 42, MonthlyAmount: 1250, DueDay: 15, TotalPayments: 2,
		StartDate:                 time.Date(2020, time.January, 1, 0, 0, 0, 0, time.UTC),
		EndDate:                   time.Date(2020, time.February, 29, 0, 0, 0, 0, time.UTC),
		AdjustmentFrequencyMonths: 3,
	}
	paymentDate := time.Date(2020, time.January, 14, 0, 0, 0, 0, time.UTC)
	items, err := uc.buildPaymentSchedule(context.Background(), contract, map[string]domain.RentPayment{
		"2020-01": {ID: 8, Period: contract.StartDate, TotalAmount: 1350, PaidAmount: 1200, PaymentDate: &paymentDate, IsPaid: true},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 2 {
		t.Fatalf("got %d installments; want 2", len(items))
	}
	if items[0].RentPaymentID != 8 || !items[0].IsPaid || items[0].PaidAmount != 1200 {
		t.Fatalf("saved payment was not preserved: %+v", items[0])
	}
	if items[1].RentPaymentID != 0 || items[1].IsPaid || items[1].TotalAmount != 1350 ||
		items[1].DueDate.Format("2006-01-02") != "2020-02-15" {
		t.Fatalf("unexpected outstanding installment: %+v", items[1])
	}
}

func TestBuildPaymentSchedulePropagatesAdjustmentError(t *testing.T) {
	expected := errors.New("calculator unavailable")
	uc := NewGetRentPaymentScheduleUseCase(nil, nil, scheduleAdjustmentCalculator{err: expected})
	nextMonth := firstDayOfMonth(time.Now().UTC()).AddDate(0, 1, 0)
	contract := &domain.RentalContract{
		ID: 42, MonthlyAmount: 1250, TotalPayments: 2,
		StartDate: nextMonth.AddDate(0, -1, 0), EndDate: nextMonth.AddDate(0, 1, 0),
		AdjustmentFrequencyMonths: 1,
	}
	if _, err := uc.buildPaymentSchedule(context.Background(), contract, nil); !errors.Is(err, expected) {
		t.Fatalf("got %v; want %v", err, expected)
	}
}

func TestBuildPaymentScheduleKeepsSuggestedAndAppliedAdjustmentsSeparate(t *testing.T) {
	nextMonth := firstDayOfMonth(time.Now().UTC()).AddDate(0, 1, 0)
	start := nextMonth.AddDate(0, -1, 0)
	uc := NewGetRentPaymentScheduleUseCase(nil, nil, scheduleAdjustmentCalculator{
		calculation: &domain.RentPaymentCalculation{
			AdjustmentPercentage: 2.5, InterestAmount: 10, TotalAmount: 1260,
			AdjustmentDetail: domain.AdjustmentDetail{Status: domain.AdjustmentStatusCalculated, UsedFallback: true},
		},
	})
	contract := &domain.RentalContract{
		ID: 42, MonthlyAmount: 1250, TotalPayments: 2,
		StartDate: start, EndDate: nextMonth.AddDate(0, 1, 0),
		AdjustmentFrequencyMonths: 1,
	}
	items, err := uc.buildPaymentSchedule(context.Background(), contract, map[string]domain.RentPayment{
		periodKey(start): {ID: 8, Period: start, AppliedAdjustmentPercentage: 2, AppliedInterestAmount: 8},
	})
	if err != nil {
		t.Fatal(err)
	}
	saved, next := items[0], items[1]
	if saved.AppliedAdjustmentPercentage != 2 || saved.AppliedInterestAmount != 8 || saved.AdjustmentDetail != nil {
		t.Fatalf("unexpected stored payment: %+v", saved)
	}
	if next.SuggestedAdjustmentPercentage != 2.5 || next.SuggestedInterestAmount != 10 ||
		next.AppliedAdjustmentPercentage != 0 || next.AppliedInterestAmount != 0 ||
		next.AdjustmentDetail == nil || !next.AdjustmentDetail.UsedFallback {
		t.Fatalf("unexpected suggestion: %+v", next)
	}
}
