import { HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  catchError,
  EMPTY,
  expand,
  from,
  map,
  mergeMap,
  of,
  reduce,
  switchMap,
  toArray,
} from 'rxjs';

import { HANDLE_API_ERROR_LOCALLY } from '@core/error/api-error-context';
import { PropertyReadApiService } from '@core/property/property-read-api.service';
import { RentPaymentApiService } from '@core/rent-payment/rent-payment-api.service';
import { PropertySummary } from '@core/property/property.model';
import { RentPaymentScheduleItem } from '@core/rent-payment/rent-payment.model';

export interface CollectionContract {
  property: PropertySummary;
  schedule: RentPaymentScheduleItem[] | null;
}

const SUMMARY_PAGE_SIZE = 25;
const MAX_CONCURRENT_SCHEDULES = 4;

@Injectable()
export class DashboardCollectionsService {
  private readonly properties = inject(PropertyReadApiService);
  private readonly payments = inject(RentPaymentApiService);

  load$() {
    const context = new HttpContext().set(HANDLE_API_ERROR_LOCALLY, true);
    const getPage = (page: number) =>
      this.properties
        .listSummaries$(page, SUMMARY_PAGE_SIZE, context)
        .pipe(map(({ data }) => ({ page, data })));

    return getPage(1).pipe(
      expand(({ page, data }) => (data.length === SUMMARY_PAGE_SIZE ? getPage(page + 1) : EMPTY)),
      reduce((contracts, { data }) => {
        for (const property of data) {
          contracts.set(property.summary.rental_contract_id, property);
        }
        return contracts;
      }, new Map<number, PropertySummary>()),
      switchMap((contracts) =>
        from(contracts.values()).pipe(
          mergeMap(
            (property, index) =>
              this.payments.getSchedule$(property.summary.rental_contract_id, context).pipe(
                map(({ data }): CollectionContract => ({ property, schedule: data })),
                catchError(() => of<CollectionContract>({ property, schedule: null })),
                map((contract) => ({ index, contract })),
              ),
            MAX_CONCURRENT_SCHEDULES,
          ),
          toArray(),
          map((results) =>
            results.sort((a, b) => a.index - b.index).map(({ contract }) => contract),
          ),
        ),
      ),
    );
  }
}
