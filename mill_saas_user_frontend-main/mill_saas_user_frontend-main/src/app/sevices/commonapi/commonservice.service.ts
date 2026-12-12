import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { HttpHeaders } from '@angular/common/http';
import { environment } from '../../../environments/environments';
import { Observable, throwError, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class CommonService {
  headers = new HttpHeaders().set('Content-Type', 'application/json');

  constructor(private http: HttpClient) {}

  fetchData(payload: any, module: any, endpoint: any): Observable<any> {
    return this.http.post(`${environment.baseURL}/${module}/${endpoint}`, payload);
  }

  downloadByUrl(url: any, module: any, endpoint: any): Observable<Blob> {
    return this.http.post(`${environment.baseURL}/${module}/${endpoint}`, url, { responseType: 'blob' });
  }

  //Error Handling
  handleError(error: HttpErrorResponse) {
    let errorMessage = 'Unknown error!';
    if (error.error instanceof ErrorEvent) {
      errorMessage = `Error: ${error.error.message}`;
    } else {
      errorMessage = `Error Code: ${error.status}\nMessage: ${error.message}`;
    }
    window.alert(errorMessage);
    return errorMessage;
  }
}
