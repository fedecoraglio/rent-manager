import { PropertySummary } from '@core/property/property.model';
import { PropertySummaryCardData } from '@ui/property-summary-card/property-summary-card.model';
import { CollectionContract } from './dashboard-collections.service';

export type CollectionStatus = 'overdue' | 'dueSoon' | 'upcoming';
export type CollectionFilter = 'actionable' | CollectionStatus;

interface CollectionRow {
  contractId: number;
  paymentId: number;
  property: string;
  tenant: string;
  period: string;
  dueDate: string;
  status: CollectionStatus;
  amount: number;
  currency: string | null;
  estimated: boolean;
  adjustmentWarning: 'pendingLabel' | 'provisionalLabel' | null;
}

interface CurrencyAmount {
  currency: string;
  amount: number;
}

const DAY_MS = 86_400_000;

function calendarDay(value: string): number {
  return Date.parse(value + 'T00:00:00Z') / DAY_MS;
}

function localDateKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function currencyCode(value?: string): string | null {
  const normalized = value?.trim().toUpperCase();
  return normalized && /^[A-Z]{3}$/.test(normalized) ? normalized : null;
}

export class DashboardMapper {
  static toCardData(property: PropertySummary): PropertySummaryCardData {
    return {
      id: property.id,
      rentalContractId: property.summary.rental_contract_id,
      title: property.title,
      tenant: property.tenant_name ?? '',
      currency: currencyCode(property.currency),
      totalPayments: property.summary.total_payments,
      paidPayments: property.summary.paid_payments,
      remainingPayments: property.summary.remaining_payments,
      currentAmount: property.summary.current_amount,
      nextSuggestedAmount: property.summary.next_suggested_amount,
      nextPendingPeriod: property.summary.next_pending_period,
      nextAdjustmentPeriod: property.summary.next_adjustment_period,
    };
  }

  static toCollections(contracts: CollectionContract[], today = new Date()) {
    const dateKey = localDateKey(today);
    const month = dateKey.slice(0, 7);
    const todayDay = calendarDay(dateKey);
    const rows: CollectionRow[] = [];
    const received = new Map<string, number>();
    const projected = new Map<string, number>();
    let receivedCount = 0;
    let projectedCount = 0;
    let projectedWithAdjustmentWarning = 0;
    let receivedWithoutAmount = 0;
    let projectedWithoutAmount = 0;
    let missingSchedules = 0;

    function addAmount(amounts: Map<string, number>, currency: string | null, amount: number) {
      if (!currency || !(amount > 0) || !Number.isFinite(amount)) return false;
      amounts.set(currency, (amounts.get(currency) ?? 0) + amount);
      return true;
    }

    for (const { property, schedule } of contracts) {
      if (schedule === null) {
        missingSchedules++;
        continue;
      }

      const currency = currencyCode(property.currency);
      for (const item of schedule) {
        const saved = item.rent_payment_id > 0;
        if (item.is_paid) {
          // A generated schedule can carry a paid_amount. Only dated, recorded payments count.
          if (saved && item.payment_date?.slice(0, 7) === month && item.payment_date <= dateKey) {
            receivedCount++;
            if (!addAmount(received, currency, item.paid_amount)) receivedWithoutAmount++;
          }
          continue;
        }

        const daysUntil = calendarDay(item.due_date) - todayDay;
        if (!Number.isFinite(daysUntil)) continue;
        const amount =
          !saved && item.suggested_total_amount > 0
            ? item.suggested_total_amount
            : item.total_amount;
        const adjustmentWarning = saved
          ? null
          : item.adjustment_detail?.status === 'missing_indexes'
            ? 'pendingLabel'
            : item.adjustment_detail?.used_fallback
              ? 'provisionalLabel'
              : null;
        rows.push({
          contractId: property.summary.rental_contract_id,
          paymentId: item.rent_payment_id,
          property: property.title,
          tenant: property.tenant_name ?? '',
          period: item.period,
          dueDate: item.due_date,
          status: daysUntil < 0 ? 'overdue' : daysUntil < 7 ? 'dueSoon' : 'upcoming',
          currency,
          amount,
          estimated: !saved,
          adjustmentWarning,
        });

        if (daysUntil >= 0 && daysUntil < 30) {
          projectedCount++;
          if (adjustmentWarning) projectedWithAdjustmentWarning++;
          if (!addAmount(projected, currency, amount)) projectedWithoutAmount++;
        }
      }
    }

    rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.contractId - b.contractId);
    const currencyAmounts = (map: Map<string, number>): CurrencyAmount[] =>
      [...map]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, amount]) => ({ currency, amount }));

    return {
      rows,
      missingSchedules,
      overdue: rows.filter(({ status }) => status === 'overdue').length,
      dueSoon: rows.filter(({ status }) => status === 'dueSoon').length,
      receivedCount,
      receivedWithoutAmount,
      received: currencyAmounts(received),
      projectedCount,
      projectedWithAdjustmentWarning,
      projectedWithoutAmount,
      projected: currencyAmounts(projected),
    };
  }
}
