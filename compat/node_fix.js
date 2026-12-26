// LICENSE_CODE JPL fixes of nodejs: what a browser has and nodejs lacks
// of a browser, and not of nodejs 22
Uint8Array.prototype.toHex ||= function(){
  return Buffer.from(this.buffer, this.byteOffset, this.byteLength)
    .toString('hex');
};
Uint8Array.fromHex ||= hex=>new Uint8Array(Buffer.from(hex, 'hex'));
