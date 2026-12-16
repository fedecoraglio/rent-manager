import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  EMPTY,
  exhaustMap,
  merge,
  Observable,
  startWith,
  Subject,
  switchMap,
  tap,
} from 'rxjs';

import { RentContractDocumentApiService } from '../documents/rent-contract-document-api.service';
import { GuidedAnswer, GuidedQuestion, GuidedQuestionId } from './guided-contract-chat.model';
import { RentContractChatApiService } from './rent-contract-chat-api.service';

type ChatError =
  | 'invalidQuestion'
  | 'authentication'
  | 'permission'
  | 'contractMissing'
  | 'unavailable'
  | 'timeout'
  | 'requestFailed';

type DocumentState = 'loading' | 'ready' | 'empty' | ChatError;

type ChatTurn = { id: number; question: string; questionId?: GuidedQuestionId } & (
  | { state: 'pending' }
  | { state: 'answered'; answer: string | GuidedAnswer }
  | { state: 'failed'; error: ChatError }
);

const MAX_QUESTION_BYTES = 8000;
// Go uses strings.TrimSpace (Unicode White_Space, not JS trim's character set).
const GO_OUTER_WHITESPACE = /^\p{White_Space}+|\p{White_Space}+$/gu;

@Injectable()
export class RentContractChatService {
  private readonly api = inject(RentContractChatApiService);
  private readonly documentsApi = inject(RentContractDocumentApiService);
  private readonly selection = new Subject<number | null>();
  private readonly checkDocuments = new Subject<void>();
  private readonly ask = new Subject<{
    question: string;
    questionId?: GuidedQuestionId;
    retryId?: number;
  }>();
  private readonly refreshCatalog = new Subject<void>();
  private nextId = 0;

  readonly draft = signal('');
  readonly guidedQuestions = signal<GuidedQuestion[]>([]);
  readonly catalogFailed = signal(false);
  readonly turns = signal<ChatTurn[]>([]);
  readonly documents = signal<DocumentState>('loading');
  private readonly question = computed(() => this.draft().replace(GO_OUTER_WHITESPACE, ''));
  readonly tooLong = computed(
    () => new TextEncoder().encode(this.question()).length > MAX_QUESTION_BYTES,
  );
  readonly sending = computed(() => this.turns().some((turn) => turn.state === 'pending'));
  readonly canSend = computed(
    () => this.documents() === 'ready' && !this.sending() && !!this.question() && !this.tooLong(),
  );

  constructor() {
    this.selection
      .pipe(
        switchMap((contractId) => {
          if (contractId === null) return EMPTY;

          this.draft.set('');
          this.turns.set([]);
          this.guidedQuestions.set([]);
          this.catalogFailed.set(false);
          this.nextId = 0;

          return merge(
            this.refreshCatalog.pipe(
              startWith(undefined),
              switchMap(() => {
                this.catalogFailed.set(false);
                return this.api.guidedQuestions$().pipe(
                  tap((questions) => this.guidedQuestions.set(questions)),
                  catchError(() => {
                    this.catalogFailed.set(true);
                    return EMPTY;
                  }),
                );
              }),
            ),
            this.checkDocuments.pipe(
              startWith(undefined),
              switchMap(() => {
                this.documents.set('loading');
                return this.documentsApi.list$(contractId).pipe(
                  tap((documents) =>
                    this.documents.set(
                      documents.some((document) => document.type === 'RENT_CONTRACT')
                        ? 'ready'
                        : 'empty',
                    ),
                  ),
                  catchError((error: unknown) => {
                    this.documents.set(this.errorFor(error));
                    return EMPTY;
                  }),
                );
              }),
            ),
            this.ask.pipe(
              exhaustMap(({ question, questionId, retryId }) => {
                const id = retryId ?? ++this.nextId;
                const turn: ChatTurn = { id, question, questionId, state: 'pending' };
                if (retryId === undefined) {
                  if (!questionId) this.draft.set('');
                  this.turns.update((turns) => [...turns, turn]);
                } else {
                  this.updateTurn(turn);
                }

                const request: Observable<string | GuidedAnswer> = questionId
                  ? this.api.askGuided$(contractId, questionId)
                  : this.api.ask$(contractId, question);
                return request.pipe(
                  tap((answer) =>
                    this.updateTurn({ id, question, questionId, state: 'answered', answer }),
                  ),
                  catchError((error: unknown) => {
                    this.updateTurn({
                      id,
                      question,
                      questionId,
                      state: 'failed',
                      error: this.errorFor(error),
                    });
                    return EMPTY;
                  }),
                );
              }),
            ),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  open(contractId: number): void {
    this.selection.next(contractId);
  }

  close(): void {
    this.selection.next(null);
  }

  refreshDocuments(): void {
    this.checkDocuments.next();
  }

  send(): void {
    if (this.canSend()) this.ask.next({ question: this.question() });
  }

  sendGuided(questionId: GuidedQuestionId): void {
    if (this.documents() !== 'ready' || this.sending()) return;
    if (!this.guidedQuestions().some((question) => question.id === questionId)) return;
    this.ask.next({ question: '', questionId });
  }

  retryCatalog(): void {
    this.refreshCatalog.next();
  }

  retry(id: number): void {
    if (this.sending() || this.documents() !== 'ready') return;
    const turn = this.turns().find((item) => item.id === id);
    if (turn?.state === 'failed')
      this.ask.next({ question: turn.question, questionId: turn.questionId, retryId: id });
  }

  private updateTurn(turn: ChatTurn): void {
    this.turns.update((turns) => turns.map((item) => (item.id === turn.id ? turn : item)));
  }

  private errorFor(error: unknown): ChatError {
    if (!(error instanceof HttpErrorResponse)) return 'requestFailed';
    const problem = error.error as { type?: string; name?: string; code?: string } | null;
    if (
      problem?.type === 'timeout' ||
      problem?.name === 'TimeoutError' ||
      problem?.code === 'AI_0002'
    ) {
      return 'timeout';
    }
    switch (error.status) {
      case 400:
        return 'invalidQuestion';
      case 401:
        return 'authentication';
      case 403:
        return 'permission';
      case 404:
        return 'contractMissing';
      case 408:
      case 504:
        return 'timeout';
      case 502:
      case 503:
        return 'unavailable';
      default:
        return 'requestFailed';
    }
  }
}
