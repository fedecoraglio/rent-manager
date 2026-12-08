import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';

import { RentContract } from '@core/rent-contract/rent-contract.model';

@Component({
  selector: 'rm-rent-contract-list-table',
  standalone: true,
  imports: [MatTableModule, MatIconModule, MatButtonModule, MatTooltipModule, TranslatePipe],
  templateUrl: './rent-contract-list-table.component.html',
  styleUrl: './rent-contract-list-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RentContractListTableComponent {
  readonly rentContracts = input<RentContract[]>([]);

  readonly view = output<number>();
  readonly edit = output<number>();
  readonly documents = output<number>();
  readonly chat = output<{ contract: RentContract; trigger: HTMLButtonElement }>();

  readonly displayedColumns = ['property', 'tenant', 'start_date', 'end_date', 'actions'];
  protected openChat(contract: RentContract, event: Event): void {
    if (event.currentTarget instanceof HTMLButtonElement) {
      this.chat.emit({ contract, trigger: event.currentTarget });
    }
  }
}
