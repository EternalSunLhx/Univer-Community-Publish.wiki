import { createHash, randomBytes as secureRandomBytes } from 'node:crypto';
import * as realFiles from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createContext, runInContext } from 'node:vm';

const FILE = 'wecom-auth-check.html';
const MARKER = '<!-- OfficeLab temporary WeCom authentication diagnostic v1 -->';
const MAX_BYTES = 2 * 1024 * 1024;
const TTL = 10 * 60 * 1000;
const EXPECTED_NAME = '@wecom/jssdk';

class DiagnosticError extends Error {}
function failure(message) { return new DiagnosticError(message); }
function bytes(value) { return Buffer.isBuffer(value) ? value : Buffer.from(value); }

async function readProduction(files, directory) {
  let index, manifest;
  try {
    index = bytes(await files.readFile(join(directory, 'index.html')));
    try { manifest = JSON.parse(bytes(await files.readFile(join(directory, 'vendor/wecom/provenance.json'))).toString('utf8')); }
    catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      manifest = JSON.parse(bytes(await files.readFile(join(directory, 'vendor/wecom/2.4.4/provenance.json'))).toString('utf8'));
    }
  } catch { throw failure('未找到现有生产页面与官方 SDK 来源记录；请在正在运行的工作台容器内执行。'); }
  if (!index.length || index.length > MAX_BYTES || !/<(?:html\b|!doctype\s+html\b)/iu.test(index.toString('utf8'))
    || !manifest || manifest.name !== EXPECTED_NAME || !/^\d+\.\d+\.\d+$/u.test(manifest.version ?? '')
    || !/^[a-f0-9]{64}$/u.test(manifest.sha256 ?? '') || !/^[A-Za-z0-9+/]{64}$/u.test(manifest.sha384 ?? '')) {
    throw failure('现有生产页面或 SDK 来源记录不符合诊断要求，未写入任何文件。');
  }
  const sdkPath = '/vendor/wecom/' + manifest.version + '/wecom.global.prod.js';
  let script;
  try { script = bytes(await files.readFile(join(directory, sdkPath.slice(1)))); }
  catch { throw failure('未找到镜像自带的官方 SDK 文件，未写入任何文件。'); }
  if (!script.length || script.length > MAX_BYTES || createHash('sha256').update(script).digest('hex') !== manifest.sha256
    || createHash('sha384').update(script).digest('base64') !== manifest.sha384) {
    throw failure('镜像内官方 SDK 的完整性校验失败，未写入任何文件。');
  }
  return { script, version: manifest.version, sdkPath, integrity: 'sha384-' + manifest.sha384 };
}

async function requestCredential(fetcher, path, parameters, label, key) {
  let result;
  try {
    const url = new URL(path, 'https://qyapi.weixin.qq.com');
    for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, value);
    const response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw failure('http');
    result = await response.json();
  } catch { throw failure(label + '请求失败，请检查容器网络与企业微信可信 IP；未写入任何凭据。'); }
  if (!result || typeof result !== 'object' || Array.isArray(result) || result.errcode && result.errcode !== 0
    || typeof result[key] !== 'string' || !result[key] || result[key].length > 4096) {
    const code = Number.isSafeInteger(result?.errcode) ? '（错误码 ' + result.errcode + '）' : '';
    throw failure(label + '获取失败' + code + '；未写入任何凭据。');
  }
  return result[key];
}

function compareOfficialSignature(script, options) {
  try {
    const context = createContext({ input: options, console: { log() {}, warn() {}, error() {} } }, {
      codeGeneration: { strings: false, wasm: false },
    });
    runInContext(script.toString('utf8'), context, { timeout: 1000 });
    const value = runInContext('ww.getSignature(input).signature', context, { timeout: 1000 });
    return typeof value === 'string' ? value : null;
  } catch { return null; }
}

const CLIENT = String.raw`
(() => {
  'use strict';
  const cfg = window.OFFICELAB_WECOM_DIAGNOSTIC;
  const entries = [], status = document.getElementById('status'), run = document.getElementById('run');
  let sdkPromise, lastConfigError;
  const known = [cfg.nonceStr, cfg.signature, cfg.url].filter(Boolean);
  function redact(value) {
    let text = String(value).slice(0, 1600);
    for (const secret of known) text = text.split(secret).join('[已脱敏]');
    text = text.replace(/https?:\/\/[^\s"'<>]+/gi, '[URL]');
    text = text.replace(/(access[_-]?token|corp[_-]?secret|app[_-]?secret|jsapi[_-]?ticket|ticket|nonce[_-]?str|nonce|signature|token|secret)["']?\s*[:=]\s*["']?[^\s"',;&<>{}]+/gi, '$1=[已脱敏]');
    return text;
  }
  function rawFields(error) {
    const value = error && typeof error === 'object' ? error : {};
    const output = {};
    for (const key of ['name','errMsg','err_msg','errmsg','message','err_desc']) {
      if (typeof value[key] === 'string') output[key] = redact(value[key]);
    }
    for (const key of ['errCode','err_code','errcode']) {
      if (typeof value[key] === 'number' && Number.isSafeInteger(value[key])) output[key] = value[key];
      else if (typeof value[key] === 'string' && /^-?\d{1,10}$/.test(value[key])) output[key] = value[key];
    }
    output.keys = Object.keys(value).slice(0, 24).map(redact);
    output.native_err_code_present = Object.prototype.hasOwnProperty.call(value, 'err_code');
    if (output.errCode === -1 && !output.native_err_code_present) output.note = '未见原生 err_code；-1 可能是 SDK 补值，不能据此判断具体原因。';
    if (!Object.keys(output).some(key => !['keys','native_err_code_present'].includes(key))) output.kind = typeof error;
    return output;
  }
  function record(stage, detail) {
    entries.push({ stage, browser_utc: new Date().toISOString(), detail });
    if (entries.length > 24) entries.shift();
    document.getElementById('details').textContent = JSON.stringify(entries, null, 2);
  }
  function meta() {
    return { sdk_version: cfg.sdkVersion, algorithm_matches: cfg.algorithmMatches,
      server_utc_at_generation: new Date(cfg.createdAt).toISOString(), browser_utc_now: new Date().toISOString(),
      browser_minus_server_generation_seconds: Math.round((Date.now() - cfg.createdAt) / 1000),
      clock_note: '该差值包含生成后到打开页面的时间，不能单独作为时钟误差。',
      entry_url_matches: location.href.split('#')[0] === cfg.url,
      has_fragment: Boolean(location.hash), origin_host_and_port: location.host,
      user_agent: redact(navigator.userAgent), token_ok: true, ticket_ok: true,
      valid_for_minutes: 10, expired: Date.now() > cfg.expiresAt };
  }
  document.getElementById('meta').textContent = JSON.stringify(meta(), null, 2);
  function sdk() {
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script'); script.src = cfg.sdkPath; script.integrity = cfg.integrity;
      script.crossOrigin = 'anonymous'; script.async = true;
      const timer = setTimeout(() => { script.remove(); reject(new Error('同源 SDK 加载超时。')); }, 12000);
      script.onload = () => { clearTimeout(timer);
        if (!window.ww || window.ww.SDK_VERSION !== cfg.sdkVersion) { reject(new Error('SDK 版本校验失败。')); return; }
        resolve(window.ww);
      };
      script.onerror = () => { clearTimeout(timer); script.remove(); reject(new Error('同源 SDK 加载失败。')); };
      document.head.append(script);
    }).catch(error => { sdkPromise = undefined; throw error; });
    return sdkPromise;
  }
  run.onclick = async () => {
    if (run.disabled) return;
    if (Date.now() > cfg.expiresAt) { status.textContent = '本诊断页已超过 10 分钟，请重新生成后再打开。'; return; }
    const exact = location.href.split('#')[0] === cfg.url && !location.hash;
    record('入口地址校验', { exact });
    if (!exact) { status.textContent = 'URL mismatch：当前入口与专用签名地址不一致，未调用鉴权；请打开脚本输出的原始地址，不要添加参数。'; return; }
    run.disabled = true; status.textContent = '正在加载同源 SDK 并检查页面鉴权…'; lastConfigError = undefined;
    try {
      const ww = await sdk();
      record('客户端环境', { isWeCom: Boolean(ww.env && ww.env.isWeCom), sdk_version: ww.SDK_VERSION });
      if (!ww.env || !ww.env.isWeCom) { status.textContent = '请从企业微信 Windows 客户端打开此诊断页。'; return; }
      ww.register({ corpId: cfg.corpId, jsApiList: ['shareAppMessage'],
        getConfigSignature(requestedUrl) {
          const exact = requestedUrl === cfg.url;
          record('SDK 请求签名地址校验', { exact, normalized_url_unchanged: requestedUrl === new URL(requestedUrl).href });
          if (!exact) throw new Error('URL mismatch');
          return { timestamp: cfg.timestamp, nonceStr: cfg.nonceStr, signature: cfg.signature };
        },
        onConfigSuccess(result) { record('页面鉴权成功', rawFields(result)); },
        onConfigFail(error) { lastConfigError = error; record('页面鉴权失败：原始 SDK 字段（已脱敏）', rawFields(error)); },
      });
      const result = await ww.checkJsApi({ jsApiList: ['shareAppMessage'] });
      record('接口检测成功', { ...rawFields(result), shareAppMessage_supported: result.checkResult && result.checkResult.shareAppMessage });
      status.textContent = '页面鉴权与接口检测已完成。本页没有调用转发或发送消息。';
    } catch (error) {
      if (!lastConfigError) record('接口检测或 SDK 初始化失败：原始字段（已脱敏）', rawFields(error));
      status.textContent = '检测失败。请复制下方诊断信息，保留原始短消息与错误码；本页没有调用转发。';
    } finally { run.disabled = false; }
  };
  document.getElementById('copy').onclick = async () => {
    const text = JSON.stringify({ meta: meta(), entries }, null, 2);
    try { await navigator.clipboard.writeText(text); status.textContent = '已复制脱敏诊断信息。'; }
    catch { document.getElementById('details').textContent = text; status.textContent = '自动复制不可用，请手动复制下方文字。'; }
  };
  window.addEventListener('unhandledrejection', event => {
    const value = event.reason;
    if (value && typeof value === 'object' && (typeof value.errMsg === 'string' || typeof value.err_msg === 'string')) {
      event.preventDefault();
      if (value !== lastConfigError) record('SDK 后台鉴权失败：原始字段（已脱敏）', rawFields(value));
    }
  });
})();`;

export function renderPage(config) {
  const data = JSON.stringify(config).replace(/</gu, '\\u003c').replace(/\u2028/gu, '\\u2028').replace(/\u2029/gu, '\\u2029');
  return '<!doctype html>\n' + MARKER + '\n<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<meta name="referrer" content="no-referrer"><title>企业微信页面鉴权诊断</title>'
    + '<style>body{font:16px/1.6 system-ui,sans-serif;max-width:980px;margin:24px auto;padding:0 18px;color:#172235}button{font:inherit;padding:9px 16px;margin:6px 8px 6px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f1f4f8;padding:14px;border-radius:8px}#status{padding:12px;background:#eef4ff}</style>'
    + '<h1>企业微信页面鉴权诊断</h1><p>只检查页面鉴权与接口能力，不打开联系人选择器、不转发、不发送消息。专用签名在生成后 10 分钟内用于本页；完成后请删除本诊断文件。</p>'
    + '<p id="status">请在企业微信客户端中点击开始检测。</p><button id="run" type="button">开始检测</button><button id="copy" type="button">复制脱敏诊断信息</button>'
    + '<h2>环境与签名算法检查</h2><pre id="meta"></pre><h2>客户端返回的实际信息</h2><pre id="details">尚未调用 SDK。</pre>'
    + '<script>window.OFFICELAB_WECOM_DIAGNOSTIC=' + data + ';</script><script>' + CLIENT + '</script></html>\n';
}

export async function main({ env = process.env, argv = process.argv.slice(2), fetcher = globalThis.fetch, files = realFiles,
  now = Date.now, randomBytes = secureRandomBytes, directory = '/app/dist/client', outputPath, log = value => console.log(value) } = {}) {
  const targetDirectory = resolve(directory), expectedOutput = join(targetDirectory, FILE);
  if (outputPath !== undefined && resolve(outputPath) !== expectedOutput || basename(expectedOutput) !== FILE) throw failure('诊断工具只允许写入固定命名的独立诊断页。');
  let explicitUrl;
  if (argv.length) {
    if (argv.length !== 2 || argv[0] !== '--url') throw failure('只支持可选参数 --url <同源诊断页地址>。');
    explicitUrl = argv[1];
  }
  let origin, url;
  try {
    const configured = new URL(env.POC_PUBLIC_ORIGIN);
    if (!['http:', 'https:'].includes(configured.protocol) || configured.username || configured.password
      || configured.pathname !== '/' || configured.search || configured.hash) throw failure('origin');
    origin = configured.origin; url = new URL(explicitUrl ?? '/' + FILE, origin);
    if (url.origin !== origin || url.username || url.password || url.pathname !== '/' + FILE || url.search || url.hash) throw failure('url');
  } catch { throw failure('请配置正确的 POC_PUBLIC_ORIGIN；诊断地址必须为同源 /wecom-auth-check.html，且不含查询参数、片段或凭据。'); }
  const corpId = env.WECOM_CORP_ID?.trim(), secret = env.WECOM_APP_SECRET?.trim();
  if (!corpId || !secret) throw failure('缺少 WECOM_CORP_ID 或 WECOM_APP_SECRET；请在现有工作台容器内执行。');
  const sdk = await readProduction(files, targetDirectory);
  try {
    const previous = bytes(await files.readFile(expectedOutput)).toString('utf8');
    if (!previous.includes(MARKER)) throw failure('目标诊断文件已存在且不属于本工具，未覆盖。');
  } catch (error) { if (error?.code !== 'ENOENT') throw failure('目标诊断文件不可安全覆盖，未写入任何文件。'); }
  const token = await requestCredential(fetcher, '/cgi-bin/gettoken', { corpid: corpId, corpsecret: secret }, 'token', 'access_token');
  const ticket = await requestCredential(fetcher, '/cgi-bin/get_jsapi_ticket', { access_token: token }, 'ticket', 'ticket');
  const createdAt = now(), timestamp = Math.floor(createdAt / 1000), nonceStr = bytes(randomBytes(18)).toString('hex');
  const signature = createHash('sha1').update('jsapi_ticket=' + ticket + '&noncestr=' + nonceStr + '&timestamp=' + timestamp + '&url=' + url.href).digest('hex');
  const official = compareOfficialSignature(sdk.script, { ticket, url: url.href, nonceStr, timestamp });
  const algorithmMatches = official === null ? null : official === signature;
  if (algorithmMatches === false) throw failure('Node 与官方 SDK 签名算法结果不一致，未生成诊断页。');
  const html = renderPage({ corpId, url: url.href, timestamp, nonceStr, signature, createdAt, expiresAt: createdAt + TTL,
    sdkVersion: sdk.version, sdkPath: sdk.sdkPath, integrity: sdk.integrity, algorithmMatches });
  if (html.includes(secret) || html.includes(token) || html.includes(ticket)) throw failure('诊断页面脱敏检查未通过，未生成文件。');
  try { await files.writeFile(expectedOutput, html, { encoding: 'utf8', mode: 0o644,
    flag: fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_TRUNC | (fsConstants.O_NOFOLLOW ?? 0) }); }
  catch { throw failure('无法写入独立诊断页，请确认容器运行用户可写生产静态目录。'); }
  const summary = { ok: true, token_ok: true, ticket_ok: true, algorithm_matches: algorithmMatches, sdk_version: sdk.version,
    output: expectedOutput, url: url.href, expires_at: new Date(createdAt + TTL).toISOString(), sends_messages: false };
  log(JSON.stringify(summary)); return summary;
}

const direct = process.argv[1] === undefined || process.argv[1] === '-' || pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (direct) main().catch(error => {
  console.error(error instanceof DiagnosticError ? error.message : '企业微信诊断页未生成。请检查容器环境、生产静态目录与网络；未输出或写入 Secret、token、ticket。');
  process.exitCode = 1;
});
