import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { ApiResponse } from '@core/api/api.model';
import { ApiUrlService } from '@core/api/api-url.service';
import { HANDLE_API_ERROR_LOCALLY } from '@core/error/api-error-context';

interface ContractChatResponse {
  answer: string;
}

// Let Go (450s) and ingress (480s) report their upstream timeout first.
const CHAT_TIMEOUT_MS = 490_000;

@Injectable()
export class RentContractChatApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  ask$(contractId: number, question: string): Observable<string> {
    return this.http
      .post<ApiResponse<ContractChatResponse>>(
        this.apiUrl.build(`/rental-contracts/${contractId}/chat`),
        { question },
        {
          context: new HttpContext().set(HANDLE_API_ERROR_LOCALLY, true),
          timeout: CHAT_TIMEOUT_MS,
        },
      )
      .pipe(map(({ data }) => data.answer));
  }
}
