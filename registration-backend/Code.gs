/**
 * Kanniyakumari ReFuture Summit 2027 – registration back end
 * ----------------------------------------------------------
 * Receives registrations from the website, saves each one to a tab in this
 * Google Sheet, and emails a confirmation:
 *   - Delegate and Visitor passes  -> Registration ID + QR code for entry
 *   - Calls, competitions, expo    -> Submission (or application) code
 *
 * Setup: see SETUP.md. In short: paste this file into Extensions > Apps Script
 * of a new Google Sheet, run setup() once, then Deploy > New deployment >
 * Web app (Execute as: Me, Who has access: Anyone) and paste the URL into
 * REG_ENDPOINT in the website's index.html.
 */

const CONFIG = {
  EVENT: 'Kanniyakumari ReFuture Summit 2027',
  DATES: '28–30 January 2027',
  VENUE: 'Rohini College of Engineering and Technology, Anjugramam, Kanniyakumari',
  SENDER_NAME: 'ReFuture Summit 2027',
  REPLY_TO: 'communications.refuture@gmail.com',
  WEBSITE: 'https://resummit-three.vercel.app/',
  ID_PREFIX: 'RF27',
  // Logo shown at the top of every email (must be a public https image URL).
  LOGO_URL: 'https://resummit-three.vercel.app/logo.png'
};

// One entry per website form. kind 'pass' = entry QR; 'code' = submission code.
const FORMS = {
  delegate: { tab: 'Delegates',            code: 'DEL', kind: 'pass', label: 'Delegate pass' },
  visitor:  { tab: 'Visitors',             code: 'VIS', kind: 'pass', label: 'Visitor pass' },
  top12:    { tab: 'TOP 12 Innovations',   code: 'T12', kind: 'code', label: 'TOP 12 Call for Innovations' },
  film:     { tab: 'Reels and Films',      code: 'FLM', kind: 'code', label: 'Reels and Short Film Competition' },
  pitch:    { tab: 'Startup Pitches',      code: 'PIT', kind: 'code', label: 'Startup pitch' },
  idea:     { tab: 'Idea Presentations',   code: 'IDE', kind: 'code', qr: true, label: 'Idea presentation' },
  culture:  { tab: 'Cultural Competitions',code: 'CUL', kind: 'code', qr: true, label: 'Cultural competition' },
  mun:      { tab: 'MUN',                  code: 'MUN', kind: 'code', qr: true, label: 'Model United Nations' },
  expo:     { tab: 'Expo Stalls',          code: 'EXP', kind: 'code', label: 'Expo stall application', codeName: 'application code' },
  pre:      { tab: 'Pre-summit Activities',code: 'PRE', kind: 'code', label: 'Pre-summit activity' }
};

const FIXED = ['Registration ID', 'Submitted at', 'Email status', 'Checked in'];

/* ---------- web endpoints ---------- */

function doGet() {
  return json({ ok: true, service: CONFIG.EVENT + ' registration' });
}

function doPost(e) {
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'bad request' }); }
  if (data.hp) return json({ ok: true, id: 'OK', emailed: true });           // spam trap filled: quietly drop
  const form = FORMS[data.form];
  if (!form || !Array.isArray(data.fields)) return json({ ok: false, error: 'unknown form' });

  const fields = data.fields
    .filter(f => f && typeof f.k === 'string')
    .slice(0, 40)
    .map(f => ({ k: f.k, l: String(f.l || f.k).slice(0, 120), v: String(f.v == null ? '' : f.v).slice(0, 2000) }));
  const email = String((fields.find(f => f.k === 'email') || {}).v || '').trim().toLowerCase();
  const name = (fields.find(f => f.k === 'name') || {}).v || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: 'invalid email' });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let id, sheet, row;
  try {
    sheet = getSheet(form.tab);
    const header = ensureHeader(sheet, fields);
    // One registration per email per form; for competitions allow several entries
    // as long as the entry title differs.
    const titleKey = ['ftitle', 'innov', 'ititle', 'team', 'act'].find(k => fields.some(f => f.k === k));
    if (isDuplicate(sheet, header, email, titleKey ? fields.find(f => f.k === titleKey) : null)) {
      return json({ ok: true, duplicate: true });
    }
    id = makeId(form.code, sheet);
    const values = header.map(h => {
      if (h === 'Registration ID') return id;
      if (h === 'Submitted at') return new Date();
      if (h === 'Email status') return 'Pending';
      if (h === 'Checked in') return '';
      const f = fields.find(x => x.l === h);
      return f ? f.v : '';
    });
    sheet.appendRow(values);
    row = sheet.getLastRow();
  } finally {
    lock.releaseLock();
  }

  const emailed = sendConfirmation(form, id, name, email, fields);
  setStatus(sheet, row, emailed ? 'Sent' : 'Pending');
  return json({ ok: true, id: id, emailed: emailed });
}

/* ---------- email ---------- */

function sendConfirmation(form, id, name, email, fields) {
  try {
    if (MailApp.getRemainingDailyQuota() < 1) return false;
    const isPass = form.kind === 'pass';
    const codeLabel = isPass ? 'Registration ID' : capital(form.codeName || 'submission code');
    const rows = fields.filter(f => f.v && f.k !== 'email')
      .map(f => `<tr><td style="padding:6px 12px 6px 0;color:#5c6a67;vertical-align:top">${esc(f.l)}</td><td style="padding:6px 0;color:#0c2b27">${esc(f.v)}</td></tr>`).join('');
    const inline = {};
    let qrHtml = '';
    if (isPass || form.qr) {
      const qr = qrBlob(id);
      if (qr) {
        inline.qr = qr;
        qrHtml = `<div style="text-align:center;margin:18px 0"><img src="cid:qr" alt="Entry QR code ${esc(id)}" width="240" height="240" style="display:inline-block"></div>
<p style="text-align:center;color:#5c6a67;font-size:14px;margin:0 0 10px">Show this QR code at the registration desk on the day. Please carry a photo ID (students: your school or college ID).</p>`;
      }
    }
    const intro = isPass
      ? `Your ${esc(form.label.toLowerCase())} for the ${CONFIG.EVENT} is confirmed.`
      : `We have received your entry for the <b>${esc(form.label)}</b>. Please quote your ${esc(form.codeName || 'submission code')} whenever you write to us.`;
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#0c2b27">
<div style="background:#076b4d;color:#fff;padding:20px 24px;border-radius:12px 12px 0 0">
${CONFIG.LOGO_URL ? `<img src="${CONFIG.LOGO_URL}" alt="" width="56" height="56" style="background:#fff;border-radius:10px;padding:4px;float:right">` : ''}
<div style="font-size:20px;font-weight:bold">${CONFIG.EVENT}</div><div style="font-size:14px;opacity:.9">${CONFIG.DATES} · ${CONFIG.VENUE}</div></div>
<div style="border:1px solid #d8e5df;border-top:0;padding:24px;border-radius:0 0 12px 12px">
<p>Dear ${esc(name || 'participant')},</p><p>${intro}</p>
<div style="background:#e6f3ed;border-radius:10px;padding:14px 18px;margin:16px 0;text-align:center">
<div style="font-size:13px;color:#5c6a67">${codeLabel}</div>
<div style="font-size:26px;font-weight:bold;letter-spacing:1px">${esc(id)}</div></div>
${qrHtml}
<p style="font-size:15px;margin-top:18px"><b>Your details</b></p>
<table style="font-size:14px;border-collapse:collapse">${rows}</table>
<p style="margin-top:20px">Programme and updates: <a href="${CONFIG.WEBSITE}">${CONFIG.WEBSITE}</a><br>Questions: <a href="mailto:${CONFIG.REPLY_TO}">${CONFIG.REPLY_TO}</a></p>
<p style="color:#5c6a67;font-size:13px">Hosted by DRDA, Kanniyakumari · Knowledge and Ecosystem Partner: StartupTN · Ecosystem Partner: Yi Kanniyakumari</p>
</div></div>`;
    const subject = isPass
      ? `Your entry pass ${id} – ${CONFIG.EVENT}`
      : `${capital(form.codeName || 'submission code')} ${id} – ${form.label}`;
    MailApp.sendEmail({
      to: email, subject: subject, htmlBody: html, inlineImages: inline,
      name: CONFIG.SENDER_NAME, replyTo: CONFIG.REPLY_TO,
      body: `${CONFIG.EVENT}\n${codeLabel}: ${id}\n${CONFIG.DATES}, ${CONFIG.VENUE}`
    });
    return true;
  } catch (err) {
    console.error('Email failed for ' + id + ': ' + err);
    return false;
  }
}

function qrBlob(text) {
  const urls = [
    'https://quickchart.io/qr?size=480&margin=2&ecLevel=M&text=' + encodeURIComponent(text),
    'https://api.qrserver.com/v1/create-qr-code/?size=480x480&margin=10&data=' + encodeURIComponent(text)
  ];
  for (const u of urls) {
    try {
      const r = UrlFetchApp.fetch(u, { muteHttpExceptions: true });
      if (r.getResponseCode() === 200) return r.getBlob().setName('qr.png');
    } catch (e) { /* try next */ }
  }
  return null;
}

/* Re-sends emails that are still "Pending" (quota used up, or a send failed).
   setup() runs this every hour. */
function sendPending() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(FORMS).forEach(key => {
    const form = FORMS[key];
    const sheet = ss.getSheetByName(form.tab);
    if (!sheet || sheet.getLastRow() < 2) return;
    const values = sheet.getDataRange().getValues();
    const header = values[0];
    const iId = header.indexOf('Registration ID'), iSt = header.indexOf('Email status');
    for (let r = 1; r < values.length; r++) {
      if (values[r][iSt] !== 'Pending') continue;
      if (MailApp.getRemainingDailyQuota() < 1) return;
      const fields = header.map((h, c) => ({ k: keyFor(h), l: h, v: String(values[r][c]) }))
        .filter(f => FIXED.indexOf(f.l) < 0);
      const email = (fields.find(f => /^email$/i.test(f.l)) || {}).v;
      const name = (fields.find(f => /name|contact person|team lead|creator/i.test(f.l)) || {}).v;
      if (!email) continue;
      const ok = sendConfirmation(form, values[r][iId], name, email, fields);
      sheet.getRange(r + 1, iSt + 1).setValue(ok ? 'Sent' : 'Pending');
    }
  });
}

/* ---------- check-in at the venue ----------
   In the Sheet: type or scan an ID into the "Check-in" tab, column A.
   This simple onEdit trigger marks the matching row "Checked in" with the time,
   and warns if it was already used. */
function onEdit(e) {
  const sh = e.range.getSheet();
  if (sh.getName() !== 'Check-in' || e.range.getColumn() !== 1 || e.range.getRow() < 2) return;
  const id = String(e.value || '').trim().toUpperCase();
  if (!id) return;
  const res = checkIn(id);
  sh.getRange(e.range.getRow(), 2, 1, 3).setValues([[res.status, res.name || '', new Date()]]);
}

function checkIn(id) {
  const ss = SpreadsheetApp.getActive();
  for (const key of Object.keys(FORMS)) {
    const sheet = ss.getSheetByName(FORMS[key].tab);
    if (!sheet || sheet.getLastRow() < 2) continue;
    const values = sheet.getDataRange().getValues();
    const h = values[0], iId = h.indexOf('Registration ID'), iCi = h.indexOf('Checked in');
    const iName = h.findIndex(x => /full name|contact person|student name|team lead|name, team/i.test(x));
    for (let r = 1; r < values.length; r++) {
      if (String(values[r][iId]).toUpperCase() === id) {
        const name = iName >= 0 ? values[r][iName] : '';
        if (values[r][iCi]) return { status: 'ALREADY CHECKED IN at ' + values[r][iCi], name: name };
        sheet.getRange(r + 1, iCi + 1).setValue(new Date());
        return { status: 'OK – ' + FORMS[key].label, name: name };
      }
    }
  }
  return { status: 'NOT FOUND' };
}

/* ---------- run once ---------- */

function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(FORMS).forEach(k => getSheet(FORMS[k].tab));
  let ci = ss.getSheetByName('Check-in');
  if (!ci) {
    ci = ss.insertSheet('Check-in');
    ci.getRange(1, 1, 1, 4).setValues([['Scan or type ID', 'Result', 'Name', 'Time']]).setFontWeight('bold');
    ci.setFrozenRows(1);
  }
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendPending').timeBased().everyHours(1).create();
  const def = ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  console.log('Setup done. Emails left today: ' + MailApp.getRemainingDailyQuota());
}

/* Sends one test confirmation of each kind to yourself. */
function testEmail() {
  const me = Session.getActiveUser().getEmail();
  sendConfirmation(FORMS.delegate, 'RF27-DEL-0000-TEST', 'Test Delegate', me,
    [{ k: 'name', l: 'Full name', v: 'Test Delegate' }, { k: 'org', l: 'Organisation', v: 'DRDA' }]);
  sendConfirmation(FORMS.top12, 'RF27-T12-0000-TEST', 'Test Innovator', me,
    [{ k: 'innov', l: 'Name of the innovation', v: 'Test innovation' }]);
  console.log('Sent 2 test emails to ' + me);
}

/* ---------- helpers ---------- */

function getSheet(tab) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(tab);
  if (!sh) {
    sh = ss.insertSheet(tab);
    sh.getRange(1, 1, 1, FIXED.length).setValues([FIXED]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function ensureHeader(sheet, fields) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  let header = sheet.getRange(1, 1, 1, lastCol).getValues()[0].filter(String);
  const missing = fields.map(f => f.l).filter(l => header.indexOf(l) < 0);
  if (missing.length) {
    sheet.getRange(1, header.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    header = header.concat(missing);
  }
  return header;
}

function isDuplicate(sheet, header, email, titleField) {
  if (sheet.getLastRow() < 2) return false;
  const iEmail = header.indexOf('Email');
  if (iEmail < 0) return false;
  const iTitle = titleField ? header.indexOf(titleField.l) : -1;
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, header.length).getValues();
  return values.some(r => String(r[iEmail]).trim().toLowerCase() === email &&
    (iTitle < 0 || String(r[iTitle]).trim().toLowerCase() === titleField.v.trim().toLowerCase()));
}

function makeId(code, sheet) {
  const n = String(sheet.getLastRow()).padStart(4, '0');           // row 2 -> 0002
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let tail = '';
  for (let i = 0; i < 3; i++) tail += abc[Math.floor(Math.random() * abc.length)];
  return `${CONFIG.ID_PREFIX}-${code}-${n}-${tail}`;
}

function setStatus(sheet, row, status) {
  const h = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.getRange(row, h.indexOf('Email status') + 1).setValue(status);
}

function keyFor(label) { return /^email$/i.test(label) ? 'email' : label; }
function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
