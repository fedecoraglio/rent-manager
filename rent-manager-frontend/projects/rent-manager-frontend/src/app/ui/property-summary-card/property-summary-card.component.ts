import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { PropertySummaryCardData } from './property-summary-card.model';

@Component({
  selector: 'rm-property-summary-card',
  standalone: true,
  imports: [CurrencyPipe, MatIconModule, RouterLink, TranslatePipe],
  templateUrl: './property-summary-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PropertySummaryCardComponent {
  readonly propertySummary = input.required<PropertySummaryCardData>();
}
