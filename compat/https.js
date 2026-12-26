// HTTPS over lifnet http/out. TLS ends at the out node.
import {ClientRequest} from './http.js';

export function request(input, opt, cb){
  return new ClientRequest(input, opt, cb, 'https:');
}

export function get(input, opt, cb){
  let req = request(input, opt, cb);
  req.end();
  return req;
}

export default {request, get};
