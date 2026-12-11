import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  NavigationEnd,
  NavigationSkipped,
  NavigationSkippedCode,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenavModule } from '@angular/material/sidenav';
import { filter, forkJoin, Subject, switchMap } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';

import { AuthService } from '@core/auth/auth.service';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { AppNotificationComponent } from '@ui/notification/app-notification.component';
import { LoadingService } from '@core/loading/loading.service';
import { RoleService } from '@core/role/role.service';
import { LocationService } from '@core/location/location.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PropertyCatalogService } from '@core/property-catalog/property-catalog.service';
import { ContractCatalogService } from '@core/contract-catalog/contract-catalog.service';

interface MenuItem {
  labelKey: string;
  icon: string;
  route: string;
}

interface MenuGroup {
  id: string;
  labelKey: string;
  icon: string;
  items: readonly MenuItem[];
}

const DESKTOP_QUERY = '(min-width: 1024px)';

@Component({
  selector: 'rm-main-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgTemplateOutlet,
    MatButtonModule,
    MatExpansionModule,
    MatIconModule,
    MatSidenavModule,
    MatProgressBarModule,
    AppNotificationComponent,
    TranslatePipe,
  ],
  templateUrl: './main-layout.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainLayoutComponent {
  private readonly authService = inject(AuthService);
  private readonly locationService = inject(LocationService);
  private readonly roleService = inject(RoleService);
  private readonly propertyCatalogService = inject(PropertyCatalogService);
  private readonly contractCatalogService = inject(ContractCatalogService);
  private readonly router = inject(Router);
  private readonly loadInitData$ = new Subject<void>();

  readonly loadingService = inject(LoadingService);

  protected readonly isDesktop = signal(false);
  protected readonly menuOpen = signal(false);
  protected readonly expandedGroup = signal<string | null>('rentals');

  protected readonly dashboard: MenuItem = {
    labelKey: 'menu.dashboard',
    icon: 'dashboard',
    route: '/app/dashboard',
  };

  protected readonly menuGroups: readonly MenuGroup[] = [
    {
      id: 'rentals',
      labelKey: 'menu.rentals',
      icon: 'real_estate_agent',
      items: [
        { labelKey: 'menu.properties', icon: 'home_work', route: '/app/properties' },
        { labelKey: 'menu.contracts', icon: 'description', route: '/app/rent-contracts' },
      ],
    },
    {
      id: 'people',
      labelKey: 'menu.people',
      icon: 'groups',
      items: [
        { labelKey: 'menu.owners', icon: 'key', route: '/app/owners' },
        { labelKey: 'menu.tenants', icon: 'person_pin', route: '/app/tenants' },
      ],
    },
    {
      id: 'administration',
      labelKey: 'menu.administration',
      icon: 'settings',
      items: [
        { labelKey: 'menu.users', icon: 'manage_accounts', route: '/app/users' },
        {
          labelKey: 'menu.inflationIndexes',
          icon: 'trending_up',
          route: '/app/inflation-indexes',
        },
      ],
    },
  ];

  constructor() {
    inject(BreakpointObserver)
      .observe(DESKTOP_QUERY)
      .pipe(takeUntilDestroyed())
      .subscribe(({ matches }) => {
        this.isDesktop.set(matches);
        this.menuOpen.set(matches);
      });

    this.expandGroupForCurrentRoute();
    this.router.events
      .pipe(
        filter(
          (event) =>
            event instanceof NavigationEnd ||
            (event instanceof NavigationSkipped &&
              event.code === NavigationSkippedCode.IgnoredSameUrlNavigation),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.expandGroupForCurrentRoute();
        if (!this.isDesktop()) {
          this.menuOpen.set(false);
        }
      });

    this.loadInitData$
      .pipe(
        switchMap(() =>
          forkJoin([
            this.roleService.listRoles$(),
            this.locationService.listCountries$(),
            this.locationService.listStates$(1),
            this.propertyCatalogService.listPropertyTypes$(),
            this.propertyCatalogService.listPropertyStatuses$(),
            this.contractCatalogService.listContractStatuses$(),
            this.contractCatalogService.listInterestCalculationTypes$(),
            this.contractCatalogService.listRentAdjustmentTypes$(),
          ]),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();

    this.loadInitData$.next();
  }

  protected onGroupClosed(id: string): void {
    if (this.expandedGroup() === id) {
      this.expandedGroup.set(null);
    }
  }

  private expandGroupForCurrentRoute(): void {
    const group = this.menuGroups.find(({ items }) =>
      items.some(({ route }) =>
        this.router.isActive(route, {
          paths: 'subset',
          queryParams: 'ignored',
          matrixParams: 'ignored',
          fragment: 'ignored',
        }),
      ),
    );
    if (group) {
      this.expandedGroup.set(group.id);
    }
  }

  logout(): void {
    this.authService.logout();
    void this.router.navigate(['/login']);
  }
}
