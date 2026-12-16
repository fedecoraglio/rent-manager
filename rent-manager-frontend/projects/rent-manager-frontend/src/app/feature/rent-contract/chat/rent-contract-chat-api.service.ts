import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { ApiResponse } from '@core/api/api.model';
import { ApiUrlService } from '@core/api/api-url.service';
import { HANDLE_API_ERROR_LOCALLY } from '@core/error/api-error-context';

import {
  GUIDED_FIELDS,
  GuidedAnswer,
  GuidedQuestion,
  GuidedQuestionId,
} from './guided-contract-chat.model';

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

  guidedQuestions$(): Observable<GuidedQuestion[]> {
    return this.http
      .get<ApiResponse<GuidedQuestion[]>>(this.apiUrl.build('/rental-contracts/chat/questions'), {
        context: new HttpContext().set(HANDLE_API_ERROR_LOCALLY, true),
      })
      .pipe(map(({ data }) => data.filter(({ id }) => Object.hasOwn(GUIDED_FIELDS, id))));
  }

  askGuided$(contractId: number, questionId: GuidedQuestionId): Observable<GuidedAnswer> {
    return this.http
      .post<ApiResponse<GuidedAnswer>>(
        this.apiUrl.build(`/rental-contracts/${contractId}/chat/guided`),
        { questionId },
        {
          context: new HttpContext().set(HANDLE_API_ERROR_LOCALLY, true),
          timeout: CHAT_TIMEOUT_MS,
        },
      )
      .pipe(
        map(({ data }) => {
          if (data.schemaVersion !== 1 || data.questionId !== questionId) {
            throw new Error('Unsupported guided chat response');
          }
          return data;
        }),
      );
  }
}
