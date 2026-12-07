import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';

import { RentContractDocumentApiService } from './rent-contract-document-api.service';
import { DOCUMENT_ACCEPT, DOCUMENT_TYPES } from './rent-contract-document.model';
import { RentContractDocumentsService } from './rent-contract-documents.service';

@Component({
  selector: 'rm-rent-contract-documents',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    MatTableModule,
    RouterLink,
    TranslatePipe,
  ],
  providers: [RentContractDocumentApiService, RentContractDocumentsService],
  templateUrl: './rent-contract-documents.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RentContractDocumentsComponent {
  protected readonly state = inject(RentContractDocumentsService);
  protected readonly types = DOCUMENT_TYPES;
  protected readonly accept = DOCUMENT_ACCEPT;
  protected readonly columns = ['filename', 'type', 'createdAt', 'size'];

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  constructor() {
    this.state.connect(
      inject(ActivatedRoute).paramMap.pipe(map((params) => Number(params.get('id')))),
    );

    effect(() => {
      const input = this.fileInput()?.nativeElement;
      if (input && !this.state.file()) input.value = '';
    });
  }

  protected selectFile(input: HTMLInputElement): void {
    this.state.file.set(input.files?.item(0) ?? null);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.state.submit();
  }
}
