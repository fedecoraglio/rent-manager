import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { ApiResponse } from '@core/api/api.model';
import { ApiUrlService } from '@core/api/api-url.service';
import { HANDLE_API_ERROR_LOCALLY } from '@core/error/api-error-context';
import { documentMime, DocumentType, RentContractDocument } from './rent-contract-document.model';

// Allow the Go AI client (450s) and ingress (480s) to return their own timeout first.
const UPLOAD_TIMEOUT_MS = 490_000;

@Injectable()
export class RentContractDocumentApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  list$(contractId: number): Observable<RentContractDocument[]> {
    return this.http
      .get<ApiResponse<RentContractDocument[]>>(this.url(contractId), {
        context: new HttpContext().set(HANDLE_API_ERROR_LOCALLY, true),
      })
      .pipe(map(({ data }) => data));
  }

  upload$(contractId: number, type: DocumentType, file: File): Observable<RentContractDocument> {
    const form = new FormData();
    // Some browsers omit the per-file MIME. Go requires a declared PDF MIME.
    const mime = documentMime(file.name) ?? file.type;
    const upload = file.type === mime ? file : new File([file], file.name, { type: mime });
    form.append('file', upload);
    form.append('type', type);

    return this.http
      .post<ApiResponse<RentContractDocument>>(this.url(contractId), form, {
        context: new HttpContext().set(HANDLE_API_ERROR_LOCALLY, true),
        timeout: UPLOAD_TIMEOUT_MS,
      })
      .pipe(map(({ data }) => data));
  }

  private url(contractId: number): string {
    return this.apiUrl.build(`/rental-contracts/${contractId}/documents`);
  }
}
