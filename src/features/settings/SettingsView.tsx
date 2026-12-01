import React, { useState } from 'react';
import { ShieldCheck, Trash2, Check, Globe, Sun, Code2, Copy } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';

interface SettingsViewProps {
  onClearAllLocalData: () => Promise<void>;
}

const APPS_SCRIPT_SNIPPET = `function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'get_contacts';

  if (action === 'clear_contacts') {
    return handleClearContacts();
  }
  if (action === 'get_session') {
    return handleGetSession();
  }
  if (action === 'clear_session') {
    return handleClearSession();
  }
  if (action === 'get_templates') {
    return handleGetTemplates();
  }

  return handleGetContacts();
}

function doPost(e) {
  try {
    var contents = e && e.postData ? e.postData.contents : '';
    var payload = {};
    if (contents) {
      payload = JSON.parse(contents);
    }
    var action = payload.action || 'sync_contacts';

    if (action === 'clear_contacts') {
      return handleClearContacts();
    } else if (action === 'replace_all_contacts') {
      return handleReplaceAllContacts(payload.contacts || []);
    } else if (action === 'delete_contact') {
      return handleDeleteContact(payload.id, payload.phone);
    } else if (action === 'sync_contacts' || action === 'sync_results') {
      return handleSyncContacts(payload.contacts || []);
    } else if (action === 'sync_session') {
      return handleSyncSession(payload.session, payload.queue || []);
    } else if (action === 'get_session') {
      return handleGetSession();
    } else if (action === 'clear_session') {
      return handleClearSession();
    } else if (action === 'sync_templates') {
      return handleSyncTemplates(payload.templates || []);
    } else if (action === 'get_templates') {
      return handleGetTemplates();
    } else if (action === 'delete_template') {
      return handleDeleteTemplate(payload.id);
    }

    return createJsonResponse({ status: 'success', message: 'Action processed' });
  } catch (err) {
    return createJsonResponse({ status: 'error', message: err.toString() });
  }
}

var HEADERS = [
  'ID',
  'Name',
  'Original Phone',
  'Normalized Phone',
  'International Phone',
  'Company',
  'Email',
  'Category',
  'Is Valid',
  'Status',
  'Is Duplicate',
  'Messaging Status',
  'Created At',
  'Last Updated'
];

function getOrCreateSheet(sheetName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var name = sheetName || 'Contacts';
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (name === 'Contacts') {
    ensureContactsHeaders(sheet);
  }
  return sheet;
}

function ensureContactsHeaders(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#E2F0D9');
  }
}

function handleClearContacts() {
  var sheet = getOrCreateSheet('Contacts');
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
  }
  return createJsonResponse({ status: 'success', message: 'Contacts cleared', count: 0 });
}

function handleReplaceAllContacts(contacts) {
  var sheet = getOrCreateSheet('Contacts');
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
  }

  if (contacts && contacts.length > 0) {
    var nowStr = new Date().toLocaleString();
    var rows = contacts.map(function(c) {
      return [
        c.id || '',
        c.name || '',
        "'" + String(c.originalPhone || ''),
        "'" + String(c.normalizedPhone || ''),
        "'" + String(c.internationalPhone || ''),
        c.company || '',
        c.email || '',
        c.category || 'عام',
        c.isValid === true ? 'TRUE' : 'FALSE',
        c.status || 'valid',
        c.isDuplicate === true ? 'TRUE' : 'FALSE',
        c.messagingStatus || 'unsent',
        c.createdAt || nowStr,
        nowStr
      ];
    });

    sheet.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
  }

  return createJsonResponse({
    status: 'success',
    message: 'Contacts replaced successfully',
    syncedCount: contacts ? contacts.length : 0
  });
}

function handleDeleteContact(id, phone) {
  var sheet = getOrCreateSheet('Contacts');
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return createJsonResponse({ status: 'success', message: 'Sheet is empty', deletedCount: 0 });
  }

  var data = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  var deletedCount = 0;

  for (var i = data.length - 1; i >= 0; i--) {
    var rowId = String(data[i][0] || '').trim();
    var rowOrigPhone = String(data[i][2] || '').replace(/['\\s]/g, '').trim();
    var rowNormPhone = String(data[i][3] || '').replace(/['\\s]/g, '').trim();
    var searchPhone = phone ? String(phone).replace(/['\\s]/g, '').trim() : '';

    var matchId = id && rowId === String(id).trim();
    var matchPhone = searchPhone && (rowNormPhone === searchPhone || rowOrigPhone === searchPhone);

    if (matchId || matchPhone) {
      sheet.deleteRow(i + 2);
      deletedCount++;
    }
  }

  return createJsonResponse({
    status: 'success',
    message: 'Deleted ' + deletedCount + ' rows',
    deletedCount: deletedCount
  });
}

function handleSyncContacts(contacts) {
  var sheet = getOrCreateSheet('Contacts');
  var lastRow = sheet.getLastRow();
  var phoneToRowMap = {};

  if (lastRow > 1) {
    var phoneColValues = sheet.getRange(2, 4, lastRow - 1, 1).getValues();
    for (var i = 0; i < phoneColValues.length; i++) {
      var p = String(phoneColValues[i][0] || '').replace(/['\\s]/g, '').trim();
      if (p) phoneToRowMap[p] = i + 2;
    }
  }

  var nowStr = new Date().toLocaleString();
  var toAppend = [];

  for (var j = 0; j < contacts.length; j++) {
    var c = contacts[j];
    var normPhone = String(c.normalizedPhone || c.originalPhone || '').replace(/['\\s]/g, '').trim();
    var targetRow = phoneToRowMap[normPhone];

    var rowData = [
      c.id || '',
      c.name || '',
      "'" + String(c.originalPhone || ''),
      "'" + String(c.normalizedPhone || ''),
      "'" + String(c.internationalPhone || ''),
      c.company || '',
      c.email || '',
      c.category || 'عام',
      c.isValid === true ? 'TRUE' : 'FALSE',
      c.status || 'valid',
      c.isDuplicate === true ? 'TRUE' : 'FALSE',
      c.messagingStatus || 'unsent',
      c.createdAt || nowStr,
      nowStr
    ];

    if (targetRow) {
      sheet.getRange(targetRow, 1, 1, HEADERS.length).setValues([rowData]);
    } else {
      toAppend.push(rowData);
    }
  }

  if (toAppend.length > 0) {
    var nextRow = sheet.getLastRow() + 1;
    sheet.getRange(nextRow, 1, toAppend.length, HEADERS.length).setValues(toAppend);
  }

  return createJsonResponse({ status: 'success', syncedCount: contacts.length });
}

function handleGetContacts() {
  var sheet = getOrCreateSheet('Contacts');
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return createJsonResponse({ status: 'success', contacts: [] });
  }

  var data = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  var contacts = [];

  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    var normPhone = String(row[3] || '').replace(/['\\s]/g, '').trim();
    var origPhone = String(row[2] || '').replace(/['\\s]/g, '').trim();
    if (!normPhone && !origPhone) continue;

    contacts.push({
      id: String(row[0] || ''),
      name: String(row[1] || ''),
      originalPhone: origPhone,
      normalizedPhone: normPhone,
      internationalPhone: String(row[4] || '').replace(/^'/, ''),
      company: String(row[5] || ''),
      email: String(row[6] || ''),
      category: String(row[7] || 'عام'),
      isValid: row[8] === 'TRUE' || row[8] === true,
      status: String(row[9] || 'valid'),
      isDuplicate: row[10] === 'TRUE' || row[10] === true,
      messagingStatus: String(row[11] || 'unsent'),
      createdAt: String(row[12] || '')
    });
  }

  return createJsonResponse({ status: 'success', contacts: contacts });
}

function handleSyncSession(session, queue) {
  var sheet = getOrCreateSheet('ActiveSession');
  sheet.clear();

  if (!session || !session.id) {
    return createJsonResponse({ status: 'success', message: 'Session cleared' });
  }

  sheet.appendRow(['ID', 'Name', 'TemplateContent', 'CurrentIndex', 'Status', 'TotalCount', 'UpdatedAt']);
  sheet.appendRow([
    session.id || '',
    session.name || '',
    session.templateContent || '',
    typeof session.currentIndex === 'number' ? session.currentIndex : 0,
    session.status || 'running',
    session.totalCount || (queue ? queue.length : 0),
    session.updatedAt || Date.now()
  ]);

  sheet.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#D9E1F2');

  sheet.appendRow(['QueueID', 'ContactID', 'ContactName', 'ContactPhone', 'Status', 'AttemptCount', 'LastAttemptAt', 'SkipReason', 'RenderedMessage']);
  sheet.getRange(3, 1, 1, 9).setFontWeight('bold').setBackground('#FFF2CC');

  if (queue && queue.length > 0) {
    var queueRows = queue.map(function(q) {
      return [
        q.id || '',
        q.contactId || '',
        q.contactName || '',
        "'" + String(q.contactPhone || ''),
        q.status || 'pending',
        q.attemptCount || 0,
        q.lastAttemptAt || '',
        q.skipReason || '',
        q.renderedMessage || ''
      ];
    });
    sheet.getRange(4, 1, queueRows.length, 9).setValues(queueRows);
  }

  return createJsonResponse({ status: 'success', message: 'Session synced successfully' });
}

function handleGetSession() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('ActiveSession');
  if (!sheet || sheet.getLastRow() < 2) {
    return createJsonResponse({ status: 'success', session: null, queue: [] });
  }

  var metaValues = sheet.getRange(2, 1, 1, 7).getValues()[0];
  var sessionId = String(metaValues[0] || '').trim();
  if (!sessionId) {
    return createJsonResponse({ status: 'success', session: null, queue: [] });
  }

  var session = {
    id: sessionId,
    name: String(metaValues[1] || 'Campaign'),
    templateContent: String(metaValues[2] || ''),
    currentIndex: Number(metaValues[3] || 0),
    status: String(metaValues[4] || 'running'),
    totalCount: Number(metaValues[5] || 0),
    createdAt: Date.now(),
    updatedAt: Number(metaValues[6] || Date.now())
  };

  var queue = [];
  var lastRow = sheet.getLastRow();
  if (lastRow >= 4) {
    var queueData = sheet.getRange(4, 1, lastRow - 3, 9).getValues();
    for (var i = 0; i < queueData.length; i++) {
      var r = queueData[i];
      if (!r[0]) continue;
      queue.push({
        id: String(r[0]),
        sessionId: session.id,
        contactId: String(r[1]),
        contactName: String(r[2]),
        contactPhone: String(r[3]).replace(/['\\s]/g, ''),
        status: String(r[4] || 'pending'),
        attemptCount: Number(r[5] || 0),
        lastAttemptAt: r[6] ? Number(r[6]) : undefined,
        skipReason: r[7] ? String(r[7]) : undefined,
        renderedMessage: String(r[8] || '')
      });
    }
  }

  return createJsonResponse({ status: 'success', session: session, queue: queue });
}

function handleClearSession() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('ActiveSession');
  if (sheet) {
    sheet.clear();
  }
  return createJsonResponse({ status: 'success', message: 'Session cleared' });
}

var TEMPLATE_HEADERS = ['ID', 'Title', 'Content', 'Category', 'CreatedAt', 'UpdatedAt'];

function handleSyncTemplates(templates) {
  var sheet = getOrCreateSheet('Templates');
  sheet.clear();
  sheet.appendRow(TEMPLATE_HEADERS);
  sheet.getRange(1, 1, 1, TEMPLATE_HEADERS.length).setFontWeight('bold').setBackground('#E2F0D9');

  if (templates && templates.length > 0) {
    var rows = templates.map(function(t) {
      return [
        t.id || '',
        t.title || '',
        t.content || '',
        t.category || 'عام',
        t.createdAt || Date.now(),
        t.updatedAt || Date.now()
      ];
    });
    sheet.getRange(2, 1, rows.length, TEMPLATE_HEADERS.length).setValues(rows);
  }

  return createJsonResponse({
    status: 'success',
    message: 'Templates synced successfully',
    syncedCount: templates ? templates.length : 0
  });
}

function handleGetTemplates() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Templates');
  if (!sheet || sheet.getLastRow() <= 1) {
    return createJsonResponse({ status: 'success', templates: [] });
  }

  var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  var templates = [];

  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    if (!row[0] && !row[1]) continue;
    templates.push({
      id: String(row[0] || ''),
      title: String(row[1] || ''),
      content: String(row[2] || ''),
      category: String(row[3] || 'عام'),
      createdAt: Number(row[4] || Date.now()),
      updatedAt: Number(row[5] || Date.now())
    });
  }

  return createJsonResponse({ status: 'success', templates: templates });
}

function handleDeleteTemplate(id) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Templates');
  if (!sheet || sheet.getLastRow() <= 1) {
    return createJsonResponse({ status: 'success', message: 'No templates' });
  }

  var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = data.length - 1; i >= 0; i--) {
    if (String(data[i][0]).trim() === String(id).trim()) {
      sheet.deleteRow(i + 2);
    }
  }

  return createJsonResponse({ status: 'success', message: 'Template deleted' });
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export const SettingsView: React.FC<SettingsViewProps> = ({ onClearAllLocalData }) => {
  const { settings, updateSettings, t } = useSettings();
  const [clearedNotice, setClearedNotice] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const handleClear = async () => {
    if (window.confirm(t.settings.confirmClearAll)) {
      await onClearAllLocalData();
      setClearedNotice(true);
      setTimeout(() => setClearedNotice(false), 4000);
    }
  };

  const isAr = settings.language === 'ar';

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.settings.title}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {isAr
            ? 'التخصيص المحلي، التفضيلات، والتحقق من الخصوصية.'
            : 'Local configuration, preferences, and privacy verification.'}
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xs space-y-6">
        {/* Language & Theme Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-emerald-600" />
              {t.settings.language}
            </label>
            <div className="flex gap-2">
              <button
                onClick={() => updateSettings({ language: 'ar' })}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer min-h-[44px] ${
                  settings.language === 'ar'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                العربية (RTL)
              </button>
              <button
                onClick={() => updateSettings({ language: 'en' })}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer min-h-[44px] ${
                  settings.language === 'en'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                English (LTR)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
              <Sun className="w-4 h-4 text-amber-500" />
              {t.settings.theme}
            </label>
            <div className="flex gap-2">
              <button
                onClick={() => updateSettings({ theme: 'light' })}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer min-h-[44px] border ${
                  settings.theme === 'light'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-transparent'
                }`}
              >
                {isAr ? 'فاتح' : 'Light'}
              </button>
              <button
                onClick={() => updateSettings({ theme: 'dark' })}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer min-h-[44px] border ${
                  settings.theme === 'dark'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-transparent'
                }`}
              >
                {isAr ? 'داكن' : 'Dark'}
              </button>
            </div>
          </div>
        </div>

        {/* Default Country */}
        <div className="pb-6 border-b border-slate-100 dark:border-slate-800">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            {t.settings.defaultCountry}
          </label>
          <select
            value={settings.defaultCountry}
            onChange={(e) => updateSettings({ defaultCountry: e.target.value })}
            className="w-full sm:w-1/2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-xs outline-hidden"
          >
            <option value="EG" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Egypt / مصر (+20)</option>
            <option value="SA" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Saudi Arabia / السعودية (+966)</option>
            <option value="AE" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">UAE / الإمارات (+971)</option>
            <option value="KW" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Kuwait / الكويت (+965)</option>
            <option value="US" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">USA / Canada (+1)</option>
            <option value="GB" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">United Kingdom (+44)</option>
            <option value="DE" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Germany (+49)</option>
          </select>
        </div>

        {/* Mock Mode (Testing & Safety) */}
        <div className="pb-6 border-b border-slate-100 dark:border-slate-800">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.mockMode}
              onChange={(e) => updateSettings({ mockMode: e.target.checked })}
              className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
            />
            <div className="text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {t.settings.mockMode}
              </span>
              <p className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
                {isAr
                  ? 'عند التفعيل، يتم محاكاة النجاح عند النقر على "فتح في واتساب" دون فتح علامات تبويب خارجية.'
                  : 'When active, clicking "Open in WhatsApp" simulates success without opening external browser tabs.'}
              </p>
            </div>
          </label>
        </div>

        {/* Google Apps Script Integration */}
        <div className="pb-6 border-b border-slate-100 dark:border-slate-800 space-y-3">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {isAr
              ? 'رابط Google Apps Script Web App (لحفظ ومزامنة الأرقام مع Google Sheets):'
              : 'Google Apps Script Web App URL (to save and sync contacts with Google Sheets):'}
          </label>
          <input
            type="url"
            dir="ltr"
            placeholder="https://script.google.com/macros/s/AKfycb.../exec"
            value={settings.googleAppsScriptUrl || ''}
            onChange={(e) => updateSettings({ googleAppsScriptUrl: e.target.value })}
            className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-xs outline-hidden font-mono"
          />
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 3000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 cursor-pointer transition min-h-[36px]"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-emerald-600" />}
              <span>
                {copiedCode
                  ? isAr
                    ? 'تم نسخ كود Apps Script!'
                    : 'Apps Script code copied!'
                  : isAr
                    ? 'نسخ كود Google Apps Script'
                    : 'Copy Google Apps Script Code'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowCode(!showCode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer transition min-h-[36px]"
            >
              <Code2 className="w-3.5 h-3.5 text-slate-500" />
              <span>
                {showCode
                  ? isAr
                    ? 'إخفاء الكود'
                    : 'Hide Code'
                  : isAr
                    ? 'معاينة كود Apps Script'
                    : 'Preview Apps Script Code'}
              </span>
            </button>
          </div>

          {showCode && (
            <div className="mt-3 p-3 bg-slate-900 text-emerald-400 font-mono text-[11px] rounded-xl overflow-x-auto max-h-64 space-y-1">
              <pre dir="ltr" className="text-left">{APPS_SCRIPT_SNIPPET}</pre>
            </div>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {isAr ? (
              <>
                💡 <strong>هام لمزامنة الحذف والاستبدال:</strong> يتيح هذا الكود المحدث في Apps Script حذف السجلات ومسحها واستبدالها بنقرة واحدة لضمان تطابق Google Sheets مع السيستيم بنسبة 100% بين جميع الأجهزة والمتصفحات.
              </>
            ) : (
              <>
                💡 <strong>Important for delete &amp; replace sync:</strong> This updated Apps Script snippet lets you delete, clear, and replace records in one click so Google Sheets stays 100% in sync across all devices and browsers.
              </>
            )}
          </p>
        </div>

        {/* Privacy Notice Card */}
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-4 rounded-xl space-y-1.5">
          <h4 className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            {t.settings.privacyNoticeTitle}
          </h4>
          <p className="text-xs text-emerald-900/80 dark:text-emerald-200/80 leading-relaxed">
            {t.settings.privacyNoticeContent}
          </p>
        </div>

        {/* Clear Data Section */}
        <div className="pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-red-600 dark:text-red-400">
                {t.settings.clearAllData}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'يمسح جداول IndexedDB لجهات الاتصال والمسودات والقوالب والجلسات.'
                  : 'Wipes IndexedDB tables for contacts, drafts, templates, and sessions.'}
              </p>
            </div>

            <button
              onClick={handleClear}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold text-white bg-red-600 hover:bg-red-700 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.settings.clearAllData}</span>
            </button>
          </div>

          {clearedNotice && (
            <div className="mt-3 p-3 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 rounded-lg text-xs flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600" />
              <span>{t.settings.dataCleared}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
