/**
 * NetEase weapi encoder, ported from `crates/ncm-api/src/crypto.rs`
 * (YetEase Music, MIT), which itself follows api-enhanced util/crypto.js.
 */
import crypto from 'node:crypto';

const IV = Buffer.from('0102030405060708');
const PRESET_KEY = Buffer.from('0CoJUm6Qyw8W8jud');
const BASE62 = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const RSA_MODULUS = 'e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7';
const RSA_EXPONENT = 65537n;

function aesCbc(buffer, key) {
  const cipher = crypto.createCipheriv('aes-128-cbc', key, IV);
  return Buffer.concat([cipher.update(buffer), cipher.final()]);
}

function modPow(base, exponent, modulus) {
  let result = 1n;
  let b = base % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    b = (b * b) % modulus;
    e >>= 1n;
  }
  return result;
}

function randomKey() {
  let out = '';
  for (let i = 0; i < 16; i++) out += BASE62[crypto.randomInt(BASE62.length)];
  return Buffer.from(out, 'ascii');
}

function rsaNoPadding(buffer) {
  const modulus = BigInt('0x' + RSA_MODULUS);
  const message = BigInt('0x' + buffer.toString('hex'));
  const encrypted = modPow(message, RSA_EXPONENT, modulus);
  return encrypted.toString(16).padStart(256, '0');
}

/** Returns the form fields expected by /weapi/* endpoints. */
export function weapi(payload) {
  const text = JSON.stringify(payload);
  const secret = randomKey();
  const first = aesCbc(Buffer.from(text, 'utf8'), PRESET_KEY).toString('base64');
  const params = aesCbc(Buffer.from(first, 'ascii'), secret).toString('base64');
  const reversed = Buffer.from(secret).reverse();
  return { params, encSecKey: rsaNoPadding(reversed) };
}
