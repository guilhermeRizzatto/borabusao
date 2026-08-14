import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class OlhovivoService {

  private token: string = "21429bb114da0828089610aaff52b8e5f4df07586f4a00b41a3e4085d01b39e6";

  private baseUrl: string = "http://api.olhovivo.sptrans.com.br/v2.1";

  constructor(private http: HttpClient) { }

  auth(){
    return this.http.post(`${this.baseUrl}/Login/Autenticar?token=${this.token}`, '');
  }


}
