import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function main({ env = process.env, fetcher = globalThis.fetch, log = console.log } = {}) {
  const corpId = env.WECOM_CORP_ID?.trim();
  const secret = env.WECOM_APP_SECRET?.trim();
  let stage = 'configuration';
  const fail = code => {
    const result = { ok: false, stage, ...(Number.isSafeInteger(code) ? { errcode: code } : {}) };
    log(JSON.stringify(result));
    return result;
  };
  if (!corpId || !secret) return fail();
  try {
    const read = async (path, parameters) => {
      const url = new URL(path, 'https://qyapi.weixin.qq.com');
      for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
      const response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Request failed');
      return response.json();
    };
    stage = 'gettoken';
    const authentication = await read('/cgi-bin/gettoken', { corpid: corpId, corpsecret: secret });
    if (!authentication || authentication.errcode !== 0 || typeof authentication.access_token !== 'string' || !authentication.access_token) {
      return fail(authentication?.errcode);
    }
    const token = authentication.access_token;
    stage = 'agent/list';
    const applications = await read('/cgi-bin/agent/list', { access_token: token });
    if (!applications || applications.errcode !== 0 || !Array.isArray(applications.agentlist) || applications.agentlist.length > 1000) {
      return fail(applications?.errcode);
    }
    const redact = value => [secret, token].reduce((text, credential) => text.split(credential).join('[redacted]'), String(value));
    const result = {
      ok: true,
      corp_id: redact(corpId),
      applications: applications.agentlist.map(item => ({
        agent_id: Number.isSafeInteger(item?.agentid) ? item.agentid : null,
        name: typeof item?.name === 'string' ? redact(item.name).replace(/[\u0000-\u001f\u007f]/gu, '').slice(0, 120) : null,
      })),
      note: 'Compare corp_id and application name / AgentID with the application in the administrator console. This does not report JS-SDK trusted domains.',
    };
    log(JSON.stringify(result));
    return result;
  } catch { return fail(); }
}

const direct = process.argv[1] === undefined || process.argv[1] === '-' || pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (direct) {
  const result = await main();
  if (!result.ok) process.exitCode = 1;
}
