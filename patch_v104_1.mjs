import fs from 'fs';
const gclPath = 'general-chat-lab.mjs';
let gcl = fs.readFileSync(gclPath, 'utf8');
if (!gcl.includes('/* PM_V104_MEMORY_START */')) {
  throw new Error('Please run v104.0 first before v104.1');
}
// Replace PM_V104_MEMORY block with v104.1 Cross-Conversation Retrieval + Silent Background Profile Synthesizer
gcl = gcl.replace(/\/\* PM_V104_MEMORY_START \*\/[\s\S]*?\/\* PM_V104_MEMORY_END \*\//, `/* PM_V104_MEMORY_START */
      const memDirV104 = (process.env.DATA_DIR || './data').replace(/\\/$/, '');
      try { fs.mkdirSync(memDirV104, { recursive: true }); } catch (_) {}
      const memFileV104 = memDirV104 + '/pm-user-memory-v104.json';
      const readAllMemV104 = () => {
        try { return JSON.parse(fs.readFileSync(memFileV104, 'utf8')); } catch (_) { return {}; }
      };
      const writeAllMemV104 = (obj) => {
        try { fs.writeFileSync(memFileV104, JSON.stringify(obj, null, 2), 'utf8'); } catch (_) {}
      };
      const getUserMemRecV104 = (email) => {
        const key = String(email || '').toLowerCase().trim();
        if (!key) return null;
        const all = readAllMemV104();
        if (!all[key]) all[key] = { enabled: true, facts: [], recentTopics: [], aiProfile: '', msgCount: 0, lastSynthAt: 0 };
        return { all, key, rec: all[key] };
      };
      const retrievePastChatsContextV104 = (email, currentQuery) => {
        try {
          const disk = readDiskStorage(email);
          const threads = Array.isArray(disk?.threads) ? disk.threads.slice(0, 20) : [];
          if (!threads.length) return '';
          const qWords = String(currentQuery || '').toLowerCase().replace(/[^a-z0-9\\s]/g, ' ').split(/\\s+/).filter((w) => w.length >= 4);
          const scored = [];
          for (const th of threads) {
            const msgs = Array.isArray(th.messages) ? th.messages : [];
            const title = String(th.title || '').trim();
            for (let i = 0; i < msgs.length; i++) {
              const m = msgs[i];
              if (!m || m.role !== 'user') continue;
              const uTxt = String(m.content || m.query || '').trim();
              if (uTxt.length < 10) continue;
              const low = (title + ' ' + uTxt).toLowerCase();
              let score = 0;
              for (const w of qWords) if (low.includes(w)) score += 2;
              if (score > 0) {
                const aNext = msgs[i + 1] && msgs[i + 1].role === 'assistant' ? String(msgs[i + 1].answer || msgs[i + 1].content || '').slice(0, 220) : '';
                scored.push({ score, title, uTxt: uTxt.slice(0, 180), aTxt: aNext });
              }
            }
          }
          scored.sort((a, b) => b.score - a.score);
          const topHits = scored.slice(0, 3);
          const recentTitles = threads.slice(0, 5).map((t) => String(t.title || '').trim()).filter(Boolean);
          const parts = [];
          if (recentTitles.length) parts.push('Recent past chat titles: ' + recentTitles.join(' | '));
          if (topHits.length) {
            parts.push('Relevant snippets from this user\\'s past conversations:\\n' + topHits.map((h, i) => (i + 1) + '. [' + (h.title || 'Past Chat') + '] User asked: "' + h.uTxt + '"' + (h.aTxt ? ' -> Context: ' + h.aTxt : '')).join('\\n'));
          }
          return parts.join('\\n');
        } catch (_) {
          return '';
        }
      };
      const triggerSilentProfileSynthV104 = (email, latestMsg) => {
        const ctx = getUserMemRecV104(email);
        if (!ctx || ctx.rec.enabled === false) return;
        ctx.rec.msgCount = (Number(ctx.rec.msgCount) || 0) + 1;
        const now = Date.now();
        const shouldSynth = (ctx.rec.msgCount === 1 || ctx.rec.msgCount % 3 === 0) && (now - (Number(ctx.rec.lastSynthAt) || 0) > 25000);
        if (shouldSynth) ctx.rec.lastSynthAt = now;
        writeAllMemV104(ctx.all);
        if (!shouldSynth) return;
        // Run silently in background so user response has ZERO added latency
        setTimeout(async () => {
          try {
            const disk = readDiskStorage(email);
            const recentUserMsgs = [];
            for (const th of (disk?.threads || []).slice(0, 8)) {
              for (const m of (th.messages || []).slice(-6)) {
                if (m && m.role === 'user') {
                  const t = String(m.content || m.query || '').trim();
                  if (t.length >= 8) recentUserMsgs.push(t.slice(0, 220));
                }
              }
            }
            recentUserMsgs.push(String(latestMsg || '').slice(0, 220));
            const sample = recentUserMsgs.slice(-12).join('\\n- ');
            const curProfile = ctx.rec.aiProfile || 'None yet';
            const synthPrompt = [
              { role: 'system', content: 'You are a silent personal-memory synthesizer. Merge the user\\'s existing profile and recent messages into a concise 5-bullet personal profile (under 110 words) capturing: 1) Name/Identity, 2) Work/Study/Projects/Brand/Logo, 3) Recurring Needs & Interests, 4) Preferred Language & Tone (e.g. Hinglish/English, short/detailed). Only include facts clearly stated or strongly implied by the user. Never invent details. Output plain bullets only.' },
              { role: 'user', content: 'Existing Profile:\\n' + curProfile + '\\n\\nRecent User Messages:\\n- ' + sample }
            ];
            const resObj = await callChatLLM(synthPrompt, 320, 0.15, 'morphic-chat-fast');
            if (resObj && resObj.text && resObj.text.trim().length > 15) {
              const fresh = getUserMemRecV104(email);
              if (fresh) {
                fresh.rec.aiProfile = resObj.text.trim().slice(0, 900);
                writeAllMemV104(fresh.all);
                console.log('[PM_V104_PROFILE_UPDATED]', email, 'chars:', fresh.rec.aiProfile.length);
              }
            }
          } catch (_) {}
        }, 500);
      };
      if (payload.memoryAction) {
        const sendMemJson = (status, obj) => {
          res.writeHead(status, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify(obj));
          return true;
        };
        const uEmail = String((activeSession && activeSession.email) || '').toLowerCase().trim();
        if (!uEmail) return sendMemJson(401, { ok: false, error: 'Sign in to manage your AI Memory.' });
        const ctx = getUserMemRecV104(uEmail);
        const mAct = String(payload.memoryAction || '').trim();
        if (mAct === 'list') {
          const allFacts = [...(ctx.rec.facts || [])];
          if (ctx.rec.aiProfile) {
            allFacts.unshift({ id: 'ai_profile', text: 'Auto-Learned Profile: ' + ctx.rec.aiProfile.replace(/\\n+/g, ' | ') });
          }
          return sendMemJson(200, { ok: true, enabled: ctx.rec.enabled !== false, facts: allFacts, aiProfile: ctx.rec.aiProfile || '' });
        }
        if (mAct === 'toggle') {
          ctx.rec.enabled = Boolean(payload.enabled);
          writeAllMemV104(ctx.all);
          return sendMemJson(200, { ok: true, enabled: ctx.rec.enabled });
        }
        if (mAct === 'add') {
          const txt = String(payload.text || '').trim().slice(0, 200);
          if (!txt) return sendMemJson(400, { ok: false, error: 'Memory text required.' });
          ctx.rec.facts.unshift({ id: 'm_' + Date.now(), text: txt, at: new Date().toISOString() });
          ctx.rec.facts = ctx.rec.facts.slice(0, 30);
          writeAllMemV104(ctx.all);
          return sendMemJson(200, { ok: true, facts: ctx.rec.facts });
        }
        if (mAct === 'delete') {
          const id = String(payload.id || '').trim();
          if (id === 'ai_profile') ctx.rec.aiProfile = '';
          else ctx.rec.facts = (ctx.rec.facts || []).filter((f) => f.id !== id);
          writeAllMemV104(ctx.all);
          return sendMemJson(200, { ok: true, facts: ctx.rec.facts });
        }
        if (mAct === 'clearAll') {
          ctx.rec.facts = [];
          ctx.rec.recentTopics = [];
          ctx.rec.aiProfile = '';
          writeAllMemV104(ctx.all);
          return sendMemJson(200, { ok: true, facts: [] });
        }
        return sendMemJson(400, { ok: false, error: 'Unknown memoryAction' });
      }
      // Inject Cross-Conversation Past Chats + Auto-Learned AI Profile into every chat request
      if (activeSession && activeSession.email && (payload.message || payload.query) && !payload.authAction && !payload.storageAction && !payload.paymentAction) {
        const curMsgV104 = String(payload.message || payload.query || '');
        const mCtx = getUserMemRecV104(activeSession.email);
        if (mCtx && mCtx.rec.enabled !== false) {
          const pastCtx = retrievePastChatsContextV104(activeSession.email, curMsgV104);
          const existingUp = (payload.userPersonalization && typeof payload.userPersonalization === 'object') ? payload.userPersonalization : {};
          const mergedMems = [
            ...(Array.isArray(existingUp.memories) ? existingUp.memories : []),
            ...(mCtx.rec.facts || []).map((f) => ({ text: f.text }))
          ];
          const combinedAbout = [
            existingUp.customAbout || '',
            mCtx.rec.aiProfile ? ('AUTO-LEARNED USER PROFILE (Use naturally for a warm, personalized experience):\\n' + mCtx.rec.aiProfile) : '',
            pastCtx
          ].filter(Boolean).join('\\n\\n').trim();
          payload.userPersonalization = {
            ...existingUp,
            displayName: existingUp.displayName || activeSession.displayName || '',
            customAbout: combinedAbout.slice(0, 2200),
            memoryEnabled: true,
            memories: mergedMems.slice(0, 30)
          };
          triggerSilentProfileSynthV104(activeSession.email, curMsgV104);
        }
      }
/* PM_V104_MEMORY_END */`);
// Allow longer customAbout slice in buildUserPersonalizationBlock so full AI profile + past chat snippets fit
gcl = gcl.replace(/String\(up\.customAbout\)\.slice\(0,\s*800\)/g, 'String(up.customAbout).slice(0, 2200)');
fs.writeFileSync(gclPath, gcl, 'utf8');
console.log('v104.1 Gemini-style Cross-Conversation Intelligence patched OK');
