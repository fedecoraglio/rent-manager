import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { NotificationService } from '@core/notification/notification.service';
import { ApiErrorResponse } from '@core/error/api-error.model';
import { HANDLE_API_ERROR_LOCALLY } from './api-error-context';

export const apiErrorInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.context.get(HANDLE_API_ERROR_LOCALLY)) return next(request);

  const notificationService = inject(NotificationService);

  return next(request).pipe(
    catchError((error: HttpErrorResponse) => {
      const apiError = error.error as Partial<ApiErrorResponse> | null;

      if (apiError?.message) {
        notificationService.showError(apiError.message);
      } else {
        notificationService.showError('Unexpected error');
      }

      return throwError(() => error);
    }),
  );
};
