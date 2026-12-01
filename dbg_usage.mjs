import fs from 'node:fs';
const lab = fs.readFileSync('general-chat-lab.mjs', 'utf8');
const m1 = lab.match(/function\s+ensureUserUsage[\s\S]{0,700}/);
console.log('=== ensureUserUsage ===\n', m1 ? m1[0] : 'NOT FOUND');
const m2 = lab.match(/if\s*\(action\s*===\s*'getMyQuota'\)[\s\S]{0,650}/);
console.log('\n=== getMyQuota ===\n', m2 ? m2[0] : 'NOT FOUND');
const lines = lab.split('\n');
console.log('\n=== ALL QUOTA & ROUTE LINES IN LAB ===');
lines.forEach((l, i) => {
  if (/PM_V87_|actionMode ===|if \(payload\.codeStudioMode\)|handleGeneralChatApi|\/api\/general-chat|\/api\/research/.test(l)) {
    console.log(`${i+1}: ${l.trim().slice(0, 140)}`);
  }
});
const ui = fs.readFileSync('general-chat-ui.js', 'utf8');
console.log('\n=== CHAT SEND FETCH URLS IN UI ===');
console.log([...new Set((ui.match(/fetch\(\s*['"`][^'"`]+['"`]/g) || []))].slice(0, 15));
