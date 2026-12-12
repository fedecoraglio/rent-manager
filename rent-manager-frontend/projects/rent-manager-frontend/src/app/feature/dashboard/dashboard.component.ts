import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, map, of, startWith, Subject, switchMap } from 'rxjs';

import { PropertySummaryCardComponent } from '@ui/property-summary-card/property-summary-card.component';
import { CollectionContract, DashboardCollectionsService } from './dashboard-collections.service';
import { CollectionFilter, DashboardMapper } from './dashboard.mapper';

type DashboardState =
  | { status: 'loading' | 'error' }
  | { status: 'ready'; contracts: CollectionContract[]; loadedAt: Date };

const PAGE_SIZE = 8;

@Component({
  selector: 'rm-dashboard',
  standalone: true,
  imports: [
    CurrencyPipe,
    DatePipe,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    RouterLink,
    PropertySummaryCardComponent,
    TranslatePipe,
  ],
  providers: [DashboardCollectionsService],
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent {
  private readonly service = inject(DashboardCollectionsService);
  private readonly refresh$ = new Subject<void>();

  protected readonly state = signal<DashboardState>({ status: 'loading' });
  protected readonly filter = signal<CollectionFilter>('actionable');
  protected readonly rowLimit = signal(PAGE_SIZE);
  protected readonly filters: readonly CollectionFilter[] = [
    'actionable',
    'overdue',
    'dueSoon',
    'upcoming',
  ];

  protected readonly overview = computed(() => {
    const state = this.state();
    if (state.status !== 'ready') return null;
    return {
      ...DashboardMapper.toCollections(state.contracts, state.loadedAt),
      properties: state.contracts.map(({ property }) => DashboardMapper.toCardData(property)),
    };
  });

  protected readonly filteredRows = computed(
    () =>
      this.overview()?.rows.filter(({ status }) =>
        this.filter() === 'actionable' ? status !== 'upcoming' : status === this.filter(),
      ) ?? [],
  );

  constructor() {
    this.refresh$
      .pipe(
        startWith(undefined),
        switchMap(() =>
          this.service.load$().pipe(
            map(
              (contracts): DashboardState => ({ status: 'ready', contracts, loadedAt: new Date() }),
            ),
            catchError(() => of<DashboardState>({ status: 'error' })),
            startWith<DashboardState>({ status: 'loading' }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((state) => this.state.set(state));
  }

  protected refresh(): void {
    this.refresh$.next();
  }

  protected select(filter: CollectionFilter): void {
    this.filter.set(filter);
    this.rowLimit.set(PAGE_SIZE);
  }

  protected showMore(): void {
    this.rowLimit.update((limit) => limit + PAGE_SIZE);
  }
}
