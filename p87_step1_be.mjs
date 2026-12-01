import fs from 'node:fs';
// === 1. PATCH general-chat-lab.mjs ===
let lab = fs.readFileSync('general-chat-lab.mjs', 'utf8');
// Replace checkAndConsumeQuota with exported variable-cost version (supports 5 / 10 / 2 code credits)
const newQuotaFn = `export function checkAndConsumeQuota(email, kind, isHd = false, cost = 1) {
  const store = loadUsersStore();
  const norm = String(email || '').trim().toLowerCase();
  if (!norm) return { ok: false, error: 'Please sign in to use Pixelmorphic AI.' };
  const u = (store.users || []).find(x => String(x.email || '').toLowerCase() === norm);
  if (!u) return { ok: false, error: 'Account not found. Please sign in again.' };
  if (u.suspended) return { ok: false, error: 'Your account is suspended. Contact support@pixelmorphicai.co.' };
  const plan = ensureUserUsage(u);
  if (plan.id === 'free' && store.globalSettings && store.globalSettings.freeTierPaused) {
    return { ok: false, error: 'Free tier is temporarily paused. Upgrade to Pro to continue.' };
  }
  const amt = Math.max(1, Number(cost) || 1);
  if (kind === 'chat') {
    if ((u.usage.chatToday || 0) + amt > plan.chatPerDay) {
      return { ok: false, error: 'Daily Chat & Study limit reached (' + u.usage.chatToday + '/' + plan.chatPerDay + ' on ' + plan.name + '). Upgrade your plan in Settings -> Billing & Plan.' };
    }
    u.usage.chatToday = (u.usage.chatToday || 0) + amt;
  } else if (kind === 'deep') {
    if ((u.usage.deepWeek || 0) + amt > plan.deepPerWeek) {
      return { ok: false, error: 'Deep Research limit reached (' + u.usage.deepWeek + '/' + plan.deepPerWeek + ' on ' + plan.name + '). Upgrade your plan in Settings -> Billing & Plan.' };
    }
    u.usage.deepWeek = (u.usage.deepWeek || 0) + amt;
  } else if (kind === 'image') {
    if (isHd && !plan.hdImages) {
      return { ok: false, error: 'HD Image generation is locked on the Free plan. Switch to Standard quality or upgrade to Pro.' };
    }
    if ((u.usage.imgMonth || 0) + amt > plan.imgPerMonth) {
      return { ok: false, error: 'Monthly Image limit reached (' + u.usage.imgMonth + '/' + plan.imgPerMonth + ' on ' + plan.name + '). Upgrade your plan in Settings -> Billing & Plan.' };
    }
    u.usage.imgMonth = (u.usage.imgMonth || 0) + amt;
  } else if (kind === 'code') {
    const used = u.usage.codeMonth || 0;
    if (used + amt > plan.codePerMonth) {
      return { ok: false, error: 'Insufficient Code Credits (Need ' + amt + ', left ' + Math.max(0, plan.codePerMonth - used) + '/' + plan.codePerMonth + ' on ' + plan.name + '). Upgrade in Settings -> Billing & Plan.' };
    }
    u.usage.codeMonth = used + amt;
  }
  u.lastActiveAt = new Date().toISOString();
  saveUsersStore(store);
  return { ok: true, plan, usage: u.usage, cost: amt, remainingCode: Math.max(0, plan.codePerMonth - (u.usage.codeMonth || 0)) };
}
export function computeCodeStudioCost(email, promptText, isEdit) {
  const store = loadUsersStore();
  const u = (store.users || []).find(x => String(x.email || '').toLowerCase() === String(email || '').trim().toLowerCase());
  const pid = (u && u.planId) || 'free';
  if (isEdit) return pid === 'max' ? 2 : 5;
  const txt = String(promptText || '');
  const isMajor = txt.length > 140 || /dashboard|ecommerce|e-commerce|full.?stack|multi.?page|saas|crm|erp|clone|portfolio|game|platform|booking|admin|website|landing|store|portal/i.test(txt);
  return isMajor ? 10 : 5;
}`;
const oldQuotaRx = /(?:export\s+)?function\s+checkAndConsumeQuota\([\s\S]*?\n\}/;
if (!oldQuotaRx.test(lab)) {
  console.error('Could not locate checkAndConsumeQuota in general-chat-lab.mjs');
  process.exit(1);
}
lab = lab.replace(oldQuotaRx, newQuotaFn);
// Wire Route 0: Code Studio (codeStudioMode)
const codeAnchor = 'if (payload.codeStudioMode) {';
if (lab.includes(codeAnchor) && !lab.includes('PM_V87_CODE_QUOTA')) {
  lab = lab.replace(codeAnchor, `${codeAnchor}
        // PM_V87_CODE_QUOTA
        if (!activeSession || !activeSession.email) {
          res.writeHead(401, { ...corsHeaders, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Please sign in to use Code Studio.' }));
          return;
        }
        const _isCodeEdit = Boolean(String(payload.currentCode || '').trim());
        const _codeCost = computeCodeStudioCost(activeSession.email, rawMessage, _isCodeEdit);
        const _codeQ = checkAndConsumeQuota(activeSession.email, 'code', false, _codeCost);
        if (!_codeQ.ok) {
          res.writeHead(429, { ...corsHeaders, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, quotaExceeded: true, error: _codeQ.error }));
          return;
        }`);
}
// Wire Route A: Image Generation
const imgAnchor = "if ((actionMode === 'image' || intent.wantsImage) && !intent.isMultiTaskImageAndText) {";
if (lab.includes(imgAnchor) && !lab.includes('PM_V87_IMG_QUOTA')) {
  lab = lab.replace(imgAnchor, `${imgAnchor}
        // PM_V87_IMG_QUOTA
        if (!activeSession || !activeSession.email) {
          res.writeHead(401, { ...corsHeaders, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Please sign in to generate images.' }));
          return;
        }
        const _imgQ = checkAndConsumeQuota(activeSession.email, 'image', String(imageQuality || '').toLowerCase() === 'hd', 1);
        if (!_imgQ.ok) {
          res.writeHead(429, { ...corsHeaders, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, quotaExceeded: true, error: _imgQ.error }));
          return;
        }`);
}
// Wire General Chat & Study Workspace (right before Route B / general chat)
const ebookAnchor = "if (actionMode === 'ebook' || intent.wantsEbook) {";
if (lab.includes(ebookAnchor) && !lab.includes('PM_V87_CHAT_QUOTA')) {
  lab = lab.replace(ebookAnchor, `// PM_V87_CHAT_QUOTA
      if (!activeSession || !activeSession.email) {
        res.writeHead(401, { ...corsHeaders, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Please sign in to chat with Pixelmorphic AI.' }));
        return;
      }
      const _chatQ = checkAndConsumeQuota(activeSession.email, 'chat', false, 1);
      if (!_chatQ.ok) {
        res.writeHead(429, { ...corsHeaders, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, quotaExceeded: true, error: _chatQ.error }));
        return;
      }
      ${ebookAnchor}`);
}
fs.writeFileSync('general-chat-lab.mjs', lab, 'utf8');
console.log('LAB WIRED => code:', lab.includes('PM_V87_CODE_QUOTA'), '| img:', lab.includes('PM_V87_IMG_QUOTA'), '| chat:', lab.includes('PM_V87_CHAT_QUOTA'));
// === 2. PATCH server.mjs (Deep Research + /api/generate + /api/ultra quota) ===
let srv = fs.readFileSync('server.mjs', 'utf8');
if (!srv.includes('checkAndConsumeQuota')) {
  srv = srv.replace(
    "import { handleGeneralChatApi } from './general-chat-lab.mjs';",
    "import { handleGeneralChatApi, getAuthenticatedSession, checkAndConsumeQuota, computeCodeStudioCost } from './general-chat-lab.mjs';"
  );
}
// Intercept Deep Research (/api/research without chatMode=1) and Code Studio (/api/generate, /api/ultra)
const srvReqAnchor = "const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);";
const srvFallbackAnchor = "if (handleGeneralChatApi(req, res)) return;";
const chosenAnchor = srv.includes(srvFallbackAnchor) ? srvFallbackAnchor : srvReqAnchor;
if (srv.includes(chosenAnchor) && !srv.includes('PM_V87_SRV_QUOTA')) {
  const guardCode = `
  // PM_V87_SRV_QUOTA: Enforce Deep Research & Code Studio quotas server-side
  if (req.method === 'POST') {
    const _uStr = String(req.url || '');
    const _isDeep = _uStr.startsWith('/api/research') && !_uStr.includes('chatMode=1') && !_uStr.includes('storage=1');
    const _isCodeApi = _uStr.startsWith('/api/generate') || _uStr.startsWith('/api/ultra');
    if (_isDeep || _isCodeApi) {
      const _sess = getAuthenticatedSession(req, null);
      if (!_sess || !_sess.email) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Please sign in to use this workspace.' }));
        return;
      }
      if (_isDeep) {
        const _dq = checkAndConsumeQuota(_sess.email, 'deep', false, 1);
        if (!_dq.ok) {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, quotaExceeded: true, error: _dq.error }));
          return;
        }
      } else if (_isCodeApi) {
        const _isEdit = /revise|edit|fix/i.test(_uStr);
        const _cc = computeCodeStudioCost(_sess.email, _uStr, _isEdit);
        const _cq = checkAndConsumeQuota(_sess.email, 'code', false, _cc);
        if (!_cq.ok) {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, quotaExceeded: true, error: _cq.error }));
          return;
        }
      }
    }
  }
`;
  srv = srv.replace(chosenAnchor, chosenAnchor + '\n' + guardCode);
}
fs.writeFileSync('server.mjs', srv, 'utf8');
console.log('SERVER WIRED => srvQuota:', srv.includes('PM_V87_SRV_QUOTA'));
