import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { environment } from '../../environments/environment';

const AUTH_SKIP_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const isApiRequest = req.url.startsWith(environment.apiUrl);

  if (!isApiRequest) {
    return next(req);
  }

  const token = authService.token();
  const headers = token && !req.headers.has('Authorization')
    ? req.headers.set('Authorization', `Bearer ${token}`)
    : req.headers;

  const authedReq = req.clone({
    headers,
    withCredentials: true
  });

  const skipRefresh = AUTH_SKIP_REFRESH_PATHS.some(path => req.url.includes(path));

  return next(authedReq).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !skipRefresh) {
        return authService.refreshAccessToken().pipe(
          switchMap(newToken => {
            if (!newToken) {
              return throwError(() => err);
            }
            const retriedReq = req.clone({
              headers: req.headers.set('Authorization', `Bearer ${newToken}`),
              withCredentials: true
            });
            return next(retriedReq);
          })
        );
      }
      return throwError(() => err);
    })
  );
};
