import fs from 'fs';
const BASE = 'https://pixelmorphicai.co';
const rows = [];
const rep = (lvl, name, detail) => {
  rows.push({ lvl, name, detail });
  console.log(`[${lvl}] ${name}: ${detail}`);
};
// 1. Live Penetration Test: Founder Users Spoof Bypass (No Auth Token)
try {
  const r = await fetch(BASE + '/api/research?chatMode=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ authAction: 'founderTrackUsers', email: 'pixelmetamorphic@gmail.com' })
  });
  const d = await r.json().catch(() => ({}));
  if (r.ok && d.ok && Array.isArray(d.users)) {
    rep('CRITICAL', 'Bypass: founderTrackUsers', `EXPOSED ${d.users.length} user emails without auth token!`);
  } else {
    rep('PASS', 'Bypass: founderTrackUsers', `Blocked (HTTP ${r.status})`);
  }
} catch (e) { rep('WARN', 'Bypass: founderTrackUsers', e.message); }
// 2. Live Penetration Test: UPI Admin Orders Spoof Bypass (No Auth Token)
try {
  const r = await fetch(BASE + '/api/research?chatMode=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentAction: 'adminListOrders', email: 'pixelmetamorphic@gmail.com' })
  });
  const d = await r.json().catch(() => ({}));
  if (r.ok && d.ok) rep('CRITICAL', 'Bypass: adminListOrders', 'EXPOSED UPI orders without auth token!');
  else rep('PASS', 'Bypass: adminListOrders', `Blocked (HTTP ${r.status})`);
} catch (e) { rep('WARN', 'Bypass: adminListOrders', e.message); }
// 3. Live Penetration Test: Unauthenticated AI Memory Access
try {
  const r = await fetch(BASE + '/api/research?chatMode=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memoryAction: 'list', email: 'pixelmetamorphic@gmail.com' })
  });
  const d = await r.json().catch(() => ({}));
  if (r.ok && d.ok) rep('CRITICAL', 'Bypass: memoryAction', 'EXPOSED user memory without auth token!');
  else rep('PASS', 'Bypass: memoryAction', `Blocked (HTTP ${r.status})`);
} catch (e) { rep('WARN', 'Bypass: memoryAction', e.message); }
// 4. Live Penetration Test: Unauthenticated Chat API Abuse (Free API Burn Check)
try {
  const r = await fetch(BASE + '/api/research?chatMode=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chatMode: true, message: 'ping', webSearch: false })
  });
  if (r.status === 401 || r.status === 403 || r.status === 429) {
    rep('PASS', 'Bypass: Unauth Chat', `Blocked unauthenticated chat (HTTP ${r.status})`);
  } else {
    rep('HIGH', 'Bypass: Unauth Chat', `Server accepted unauthenticated chat (HTTP ${r.status}) ? bots can burn fal.ai balance!`);
  }
} catch (e) { rep('WARN', 'Bypass: Unauth Chat', e.message); }
// 5. Static XSS & Code Safety Checks
const gc = fs.existsSync('general-chat-ui.js') ? fs.readFileSync('general-chat-ui.js', 'utf8') : '';
if (gc.includes('${u.displayName}') || gc.includes('${f.text}')) {
  rep('HIGH', 'XSS: Modals', 'Unescaped template interpolation (${u.displayName} / ${f.text}) in innerHTML');
} else {
  rep('PASS', 'XSS: Modals', 'Modal templates escaped');
}
// 6. All Live Routes + CSP + Live Feeds
const routes = ['/', '/pricing', '/code-studio', '/pdf-tools', '/privacy', '/terms', '/refund', '/robots.txt', '/sitemap.xml', '/logo.png', '/manifest.json'];
for (const rt of routes) {
  try {
    const r = await fetch(BASE + rt);
    rep(r.ok ? 'PASS' : 'FAIL', 'Route ' + rt, `HTTP ${r.status}`);
  } catch (e) { rep('FAIL', 'Route ' + rt, e.message); }
}
for (const [lbl, u] of [
  ['Live Forex', 'https://open.er-api.com/v6/latest/USD'],
  ['Live Gold (gold-api)', 'https://api.gold-api.com/price/XAU'],
  ['Google News RSS', 'https://news.google.com/rss/search?q=India&hl=en-IN&gl=IN&ceid=IN:en']
]) {
  try {
    const r = await fetch(u);
    rep(r.ok ? 'PASS' : 'FAIL', lbl, `HTTP ${r.status}`);
  } catch (e) { rep('FAIL', lbl, e.message); }
}
const crit = rows.filter(x => x.lvl === 'CRITICAL' || x.lvl === 'HIGH' || x.lvl === 'FAIL').length;
console.log(`\n=== AUDIT SUMMARY: ${rows.length - crit} OK | ${crit} ISSUES TO FIX ===`);
