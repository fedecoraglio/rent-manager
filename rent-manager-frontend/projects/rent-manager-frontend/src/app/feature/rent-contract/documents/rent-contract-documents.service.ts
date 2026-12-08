import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import {
  catchError,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  finalize,
  merge,
  Observable,
  startWith,
  Subject,
  switchMap,
  tap,
} from 'rxjs';

import { ContractCatalogService } from '@core/contract-catalog/contract-catalog.service';
import { HANDLE_API_ERROR_LOCALLY } from '@core/error/api-error-context';
import { NotificationService } from '@core/notification/notification.service';
import { RentContractReadApiService } from '@core/rent-contract/rent-contract-read-api.service';
import { RentContract } from '@core/rent-contract/rent-contract.model';
import { RentContractDocumentApiService } from './rent-contract-document-api.service';
import {
  DocumentType,
  RentContractDocument,
  validateDocumentFile,
} from './rent-contract-document.model';

type ListState = 'loading' | 'ready' | 'error';
type UploadError =
  | 'uploadFailed'
  | 'invalidFormat'
  | 'oversize'
  | 'invalidContent'
  | 'conflict'
  | 'unavailable'
  | 'unknownUpload'
  | 'unknownUploadRefreshed';

@Injectable()
export class RentContractDocumentsService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly contractApi = inject(RentContractReadApiService);
  private readonly documentsApi = inject(RentContractDocumentApiService);
  private readonly catalog = inject(ContractCatalogService);
  private readonly notifications = inject(NotificationService);
  private readonly translate = inject(TranslateService);
  private readonly refreshRequests = new Subject<void>();
  private readonly submitRequests = new Subject<void>();

  readonly contract = signal<RentContract | null>(null);
  readonly contractError = signal<'contractMissing' | 'contractError' | null>(null);
  readonly documents = signal<RentContractDocument[]>([]);
  readonly listState = signal<ListState>('loading');
  readonly file = signal<File | null>(null);
  readonly type = signal<DocumentType | null>(null);
  readonly uploading = signal(false);
  readonly uploadError = signal<UploadError | null>(null);
  readonly uploadedButNotRefreshed = signal(false);
  readonly fileError = computed(() => {
    const file = this.file();
    return file ? validateDocumentFile(file) : null;
  });
  readonly status = computed(() => {
    const contract = this.contract();
    return this.catalog
      .contractStatusesSignal()
      .find((status) => status.id === contract?.status_id);
  });
  readonly existingRentContract = computed(() =>
    this.documents().some((document) => document.type === 'RENT_CONTRACT'),
  );
  readonly awaitingRefresh = computed(() => this.uploadError() === 'unknownUpload');
  readonly canUpload = computed(
    () =>
      !!this.contract() &&
      !!this.type() &&
      !!this.file() &&
      !this.fileError() &&
      !this.uploading() &&
      !this.awaitingRefresh() &&
      (this.type() !== 'RENT_CONTRACT' || this.listState() === 'ready'),
  );

  connect(contractIds$: Observable<number>): void {
    contractIds$
      .pipe(
        distinctUntilChanged(),
        switchMap((id) => {
          this.reset();
          if (!Number.isSafeInteger(id) || id <= 0) {
            this.contractError.set('contractMissing');
            return EMPTY;
          }

          return this.contractApi
            .getById$(id, new HttpContext().set(HANDLE_API_ERROR_LOCALLY, true))
            .pipe(
              catchError((error: HttpErrorResponse) => {
                this.contractError.set(error.status === 404 ? 'contractMissing' : 'contractError');
                return EMPTY;
              }),
              switchMap(({ data }) => {
                if (!data) {
                  this.contractError.set('contractMissing');
                  return EMPTY;
                }

                this.contract.set(data);
                return merge(
                  this.refreshRequests.pipe(
                    startWith(undefined),
                    switchMap(() => this.loadDocuments$(id)),
                  ),
                  this.submitRequests.pipe(exhaustMap(() => this.upload$(id))),
                );
              }),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  refresh(): void {
    if (!this.uploading()) this.refreshRequests.next();
  }

  submit(): void {
    this.submitRequests.next();
  }

  private loadDocuments$(id: number): Observable<RentContractDocument[]> {
    this.listState.set('loading');

    return this.documentsApi.list$(id).pipe(
      tap((documents) => {
        this.documents.set(documents);
        this.listState.set('ready');
        this.uploadedButNotRefreshed.set(false);
        if (this.awaitingRefresh()) this.uploadError.set('unknownUploadRefreshed');
      }),
      catchError(() => {
        this.listState.set('error');
        return EMPTY;
      }),
    );
  }

  private upload$(id: number): Observable<RentContractDocument> {
    const type = this.type();
    const file = this.file();
    if (!this.canUpload() || !type || !file) return EMPTY;

    if (
      type === 'RENT_CONTRACT' &&
      this.existingRentContract() &&
      !window.confirm(this.translate.instant('rentContracts.documents.confirmReplace'))
    ) {
      return EMPTY;
    }

    this.uploadError.set(null);
    this.uploading.set(true);
    return this.documentsApi.upload$(id, type, file).pipe(
      tap(() => {
        this.type.set(null);
        this.file.set(null);
        this.uploadedButNotRefreshed.set(true);
        this.notifications.showSuccess(this.translate.instant('rentContracts.documents.uploaded'));
        this.refreshRequests.next();
      }),
      catchError((error: HttpErrorResponse) => {
        this.uploadError.set(this.uploadErrorFor(error.status));
        if (error.status === 409) this.refreshRequests.next();
        return EMPTY;
      }),
      finalize(() => this.uploading.set(false)),
    );
  }

  private uploadErrorFor(status: number): UploadError {
    switch (status) {
      case 0:
      case 408:
      case 504:
        return 'unknownUpload';
      case 409:
        return 'conflict';
      case 413:
        return 'oversize';
      case 415:
        return 'invalidFormat';
      case 422:
        return 'invalidContent';
      case 503:
        return 'unavailable';
      default:
        return 'uploadFailed';
    }
  }

  private reset(): void {
    this.contract.set(null);
    this.contractError.set(null);
    this.documents.set([]);
    this.listState.set('loading');
    this.type.set(null);
    this.file.set(null);
    this.uploadError.set(null);
    this.uploadedButNotRefreshed.set(false);
  }
}
