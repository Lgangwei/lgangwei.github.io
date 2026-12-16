// The outer key never belongs to the published site. The paired browser keeps
// only a non-extractable decryption key, separate from the user's unlock code.
const context = new TextEncoder().encode('schedule/phone/v1');
const sub = () => globalThis.crypto.subtle;

function bytes(value, limit) {
  if (typeof value !== 'string' || !value.length || value.length > limit || /[^A-Za-z0-9_-]/.test(value)) throw Error('FORMAT');
  const raw = Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
  if (base64url(raw) !== value) throw Error('FORMAT');
  return raw;
}
export function base64url(arr) {
  let text = '';
  for (let i = 0; i < arr.length; i += 8192) text += String.fromCharCode(...arr.subarray(i, i + 8192));
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function deviceKey(token) {
  const data = bytes(token,43);
  if (data.length !== 32) throw Error('FORMAT');
  return sub().importKey('raw', data, 'AES-GCM', false, ['decrypt']);
}
export async function wrapForPhone(datasetBox, raw) {
  if (raw.byteLength !== 32) throw Error('KEY');
  const key = await sub().importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new TextEncoder().encode(JSON.stringify(datasetBox));
  const sealed = await sub().encrypt({name:'AES-GCM', iv, additionalData:context}, key, body);
  return {format: 'schedule-device-1', nonce:base64url(iv), box:base64url(new Uint8Array(sealed))};
}
export async function unwrapForPhone(payload, key) {
  if (payload?.format !== 'schedule-device-1') throw Error('FORMAT');
  const iv = bytes(payload.nonce,16);
  if (iv.length !== 12) throw Error('FORMAT');
  const body = await sub().decrypt({name:'AES-GCM',iv,additionalData:context},key,bytes(payload.box,4000000));
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body));
}
export function parsePair(hash) {
  if (!hash.startsWith('#pair=')) return null;
  if (!/^#pair=[a-zA-Z0-9_-]{43}$/.test(hash)) throw Error('FORMAT');
  return hash.slice(6);
}
export async function keyStore(op, key) {
  if (!['get','put','delete'].includes(op)) throw Error('OP');
  const db = await new Promise((resolve,reject) => {
    const req = indexedDB.open('steven-schedule-device-v1',1);
    req.onupgradeneeded = () => req.result.createObjectStore('pairing');
    req.onsuccess = () => resolve(req.result);
    req.onerror = req.onblocked = () => reject(Error('STORE'));
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('pairing',op === 'get'?'readonly':'readwrite');
      const s = tx.objectStore('pairing');
      const req = op === 'put' ? s.put(key, 'device') : s[op]('device');
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(Error('STORE'));
    });
  } finally { db.close(); }
}
