import { A11yModule } from '@angular/cdk/a11y';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { RentContract } from '@core/rent-contract/rent-contract.model';
import { RentContractDocumentApiService } from '../documents/rent-contract-document-api.service';
import { GUIDED_FIELDS } from './guided-contract-chat.model';
import { RentContractChatApiService } from './rent-contract-chat-api.service';
import { RentContractChatService } from './rent-contract-chat.service';

@Component({
  selector: 'rm-rent-contract-chat',
  standalone: true,
  imports: [
    A11yModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTooltipModule,
    RouterLink,
    TranslatePipe,
  ],
  providers: [RentContractChatService, RentContractChatApiService, RentContractDocumentApiService],
  templateUrl: './rent-contract-chat.component.html',
  host: { class: 'flex h-full flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RentContractChatComponent {
  readonly contract = input.required<RentContract>();
  readonly active = input.required<boolean>();
  readonly closeRequested = output<void>();

  protected readonly guidedFields = GUIDED_FIELDS;
  protected readonly chat = inject(RentContractChatService);
  private readonly history = viewChild<ElementRef<HTMLElement>>('history');

  constructor() {
    effect(() => {
      const id = this.active() ? this.contract().id : null;
      untracked(() => {
        if (id === null) this.chat.close();
        else this.chat.open(id);
      });
    });

    afterRenderEffect(() => {
      const turns = this.chat.turns();
      const history = this.history()?.nativeElement;
      if (history && turns.length) history.scrollTop = history.scrollHeight;
    });
  }

  stop(): void {
    this.chat.close();
  }

  protected updateDraft(event: Event): void {
    this.chat.draft.set((event.target as HTMLTextAreaElement).value);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.chat.send();
  }

  protected onEnter(event: Event): void {
    if (
      !(event instanceof KeyboardEvent) ||
      event.shiftKey ||
      event.isComposing ||
      event.keyCode === 229
    )
      return;
    event.preventDefault();
    this.chat.send();
  }
}
