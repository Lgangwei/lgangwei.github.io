import {deviceKey, parsePair, keyStore, unwrapForPhone} from './pairing.mjs';

let device;
const byId = id => document.getElementById(id);
async function retrieve() {
  const result = await fetch('./schedule.enc.json', {
    cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer'
  });
  if (!result.ok || Number(result.headers.get('content-length')) > 4100000) throw Error('NETWORK');
  return result.json();
}
export async function loadPairedEnvelope() {
  if (!device) throw Error('UNPAIRED');
  return unwrapForPhone(await retrieve(), device);
}

export async function preparePhone() {
  const incoming = window.__takeSchedulePairing?.();
  const form = byId('unlock-form');
  const note = byId('pair-info');
  const title = byId('unlock-title');
  const forget = byId('forget-device');
  function fail(message, retry=false) {
    title.textContent = '连接这台设备';
    note.textContent = message;
    byId('retry-pair').hidden = !retry;
    return false;
  }
  if (!globalThis.crypto?.subtle) return fail('请使用支持加密的新版 Safari 或 Chrome，打开 HTTPS 网址。');
  if (window.top !== window.self) return fail('请在独立浏览器窗口打开日程。');
  if (incoming) {
    let candidate;
    try { candidate = await deviceKey(parsePair(incoming)); }
    catch { return fail('配对链接不完整，请重新扫描 Mac 上的私人二维码。',true); }
    let payload;
    try { payload = await retrieve(); }
    catch { return fail('未能读取日程。请检查网络后重新扫码。',true); }
    try { await unwrapForPhone(payload,candidate); }
    catch { return fail('这个配对码与当前日程不匹配。请扫描最新的二维码。',true); }
    device = candidate;
    try {
      await keyStore('put',candidate);
      const stored = await keyStore('get');
      await unwrapForPhone(payload,stored);
      device = stored;
      note.textContent = '已配对。下次用同一浏览器打开即可。';
    } catch {
      note.textContent = '当前浏览器无法记住配对，重新打开时需再次扫码。';
    }
  } else {
    try { device = await keyStore('get'); }
    catch { return fail('无法读取配对信息。请使用普通浏览窗口，允许网站存储后再扫码。',true); }
    if (!device) return fail('用手机相机扫描 Mac 上的私人配对码，在常用浏览器打开。用电脑访问时，请从 Mac 上的配对页进入。');
    note.textContent = '此浏览器已配对。日程仅在本机解密。';
  }
  title.textContent = '解锁个人日程';
  form.hidden = false;
  forget.hidden = false;
  forget.onclick = async () => {
    if (!confirm('取消本浏览器的配对？再次打开需重新扫码，本地加密记录会保留。')) return;
    try { await keyStore('delete'); location.replace(location.pathname); }
    catch { note.textContent = '取消配对失败，请重试。'; }
  };
  return true;
}
