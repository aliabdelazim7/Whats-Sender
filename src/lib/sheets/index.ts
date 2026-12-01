import { Contact, CampaignSession, QueueItem, MessageTemplate } from '../../types';
import { detectCountryFromPhone } from '../phone';

export interface SyncResponse {
  success: boolean;
  message?: string;
  syncedCount?: number;
}

/**
 * Format contact list for Apps Script payload.
 */
function formatContactsForPayload(contacts: Contact[]) {
  return contacts.map((c) => ({
    id: c.id,
    name: c.name || '',
    originalPhone: c.originalPhone || '',
    normalizedPhone: c.normalizedPhone || '',
    internationalPhone: c.internationalPhone || '',
    countryCode: c.countryCode || detectCountryFromPhone(c.normalizedPhone || c.originalPhone),
    company: c.company || '',
    email: c.email || '',
    category: c.category || 'عام',
    isValid: c.isValidPhone,
    status: c.phoneStatus,
    isDuplicate: c.isDuplicate || false,
    excludedFromSession: Boolean(c.excludedFromSession),
    messagingStatus: c.messagingStatus || 'unsent',
    createdAt: new Date(c.createdAt).toLocaleString(),
  }));
}

/**
 * Shared POST helper for Google Apps Script Web App requests.
 * Checks response.ok and never swallows errors as success.
 */
async function postToAppsScript(
  webAppUrl: string,
  payload: Record<string, unknown>
): Promise<{ ok: true; data: any } | { ok: false; response: SyncResponse }> {
  try {
    const response = await fetch(webAppUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (response.ok === false) {
      return {
        ok: false,
        response: {
          success: false,
          message: `HTTP ${response.status}: فشل الاتصال بـ Google Sheets`,
        },
      };
    }

    const data = await response.json();
    return { ok: true, data };
  } catch (err: any) {
    return {
      ok: false,
      response: {
        success: false,
        message: err?.message || 'فشل الاتصال بـ Google Sheets',
      },
    };
  }
}

/**
 * Sends contacts or campaign results to Google Apps Script Web App.
 * Uses text/plain to avoid CORS preflight (OPTIONS) issues with Google Apps Script redirects.
 */
export async function syncToGoogleSheets(
  webAppUrl: string,
  contacts: Contact[],
  action: 'sync_contacts' | 'sync_results' = 'sync_contacts'
): Promise<SyncResponse> {
  if (!webAppUrl || !webAppUrl.trim()) {
    throw new Error('يرجى تحديد رابط Google Apps Script Web App في الإعدادات');
  }

  const payload = {
    action,
    timestamp: new Date().toISOString(),
    contacts: formatContactsForPayload(contacts),
  };

  const res = await postToAppsScript(webAppUrl, payload);
  if (!res.ok) return res.response;

  return {
    success: res.data.status === 'success' || res.data.success === true,
    message: res.data.message || 'تمت المزامنة بنجاح',
    syncedCount: res.data.syncedCount || contacts.length,
  };
}

/**
 * Replaces all contacts in Google Sheets with the current authoritative contact list.
 * This wipes old stale/deleted rows and guarantees 1:1 parity.
 */
export async function replaceAllGoogleSheetsContacts(
  webAppUrl: string,
  contacts: Contact[]
): Promise<SyncResponse> {
  if (!webAppUrl || !webAppUrl.trim()) {
    throw new Error('يرجى تحديد رابط Google Apps Script Web App في الإعدادات');
  }

  const payload = {
    action: 'replace_all_contacts',
    timestamp: new Date().toISOString(),
    contacts: formatContactsForPayload(contacts),
  };

  const res = await postToAppsScript(webAppUrl, payload);
  if (!res.ok) return res.response;

  return {
    success: res.data.status === 'success' || res.data.success === true,
    message: res.data.message || 'تم استبدال وحفظ جميع الأرقام في Google Sheets بنجاح',
    syncedCount: res.data.syncedCount || contacts.length,
  };
}

/**
 * Clears all contact rows in Google Sheets.
 * Tries POST first, and falls back to GET ?action=clear_contacts if POST fails.
 */
export async function clearGoogleSheetsContacts(webAppUrl: string): Promise<SyncResponse> {
  if (!webAppUrl || !webAppUrl.trim()) return { success: false };

  const payload = {
    action: 'clear_contacts',
    timestamp: new Date().toISOString(),
  };

  const res = await postToAppsScript(webAppUrl, payload);
  if (res.ok && (res.data.status === 'success' || res.data.success === true)) {
    return {
      success: true,
      message: res.data.message || 'تم مسح الأرقام من Google Sheets بنجاح',
      syncedCount: 0,
    };
  }

  // Fallback to GET ?action=clear_contacts (handles environments where POST redirect is blocked)
  try {
    const url = `${webAppUrl.trim()}${webAppUrl.includes('?') ? '&' : '?'}action=clear_contacts`;
    const getRes = await fetch(url);
    if (getRes.ok) {
      const data = await getRes.json().catch(() => ({}));
      if (data.status === 'success' || data.success === true) {
        return {
          success: true,
          message: data.message || 'تم مسح الأرقام من Google Sheets بنجاح',
          syncedCount: 0,
        };
      }
    }
  } catch {
    // ignore fallback error and return original error response
  }

  return res.ok ? { success: false, message: 'فشل مسح الأرقام من Google Sheets' } : res.response;
}

/**
 * Deletes a single contact from Google Sheets by ID or phone number.
 */
export async function deleteGoogleSheetsContact(
  webAppUrl: string,
  contactId: string,
  phone?: string
): Promise<SyncResponse> {
  if (!webAppUrl || !webAppUrl.trim()) return { success: false };

  const payload = {
    action: 'delete_contact',
    id: contactId,
    phone: phone || '',
    timestamp: new Date().toISOString(),
  };

  const res = await postToAppsScript(webAppUrl, payload);
  if (!res.ok) return res.response;

  return {
    success: res.data.status === 'success' || res.data.success === true,
    message: res.data.message || 'تم حذف جهة الاتصال من Google Sheets بنجاح',
  };
}

/**
 * Fetches contacts from Google Sheets with explicit status ('ok' | 'error') so callers
 * can distinguish a genuinely cleared remote sheet from a network/parse failure.
 */
export async function fetchContactsWithStatusFromGoogleSheets(
  webAppUrl: string
): Promise<{ status: 'ok' | 'error'; contacts: Contact[] }> {
  if (!webAppUrl || !webAppUrl.trim()) return { status: 'error', contacts: [] };

  try {
    const url = `${webAppUrl.trim()}${webAppUrl.includes('?') ? '&' : '?'}action=get_contacts`;
    const response = await fetch(url);
    if (response.ok === false) return { status: 'error', contacts: [] };
    const text = await response.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      return { status: 'error', contacts: [] };
    }

    if (data && Array.isArray(data.contacts)) {
      const uniqueMap = new Map<string, Contact>();

      data.contacts.forEach((c: any) => {
        const phoneKey = c.normalizedPhone || c.originalPhone;
        if (!phoneKey) return;

        const contactObj: Contact = {
          id: c.id || `sheet_${phoneKey}`,
          name: c.name || '',
          originalPhone: c.originalPhone || '',
          normalizedPhone: c.normalizedPhone || '',
          internationalPhone: c.internationalPhone || '',
          countryCode: c.countryCode || detectCountryFromPhone(c.normalizedPhone || c.originalPhone),
          isValidPhone: c.isValid !== false && Boolean(c.normalizedPhone),
          phoneStatus: c.status || 'valid',
          company: c.company || '',
          email: c.email || '',
          category: c.category || 'عام',
          customFields: {},
          isDuplicate: false,
          excludedFromSession: Boolean(c.excludedFromSession),
          messagingStatus:
            c.messagingStatus === 'sent'
              ? 'sent'
              : c.messagingStatus === 'skipped'
                ? 'skipped'
                : 'unsent',
          createdAt: c.createdAt ? new Date(c.createdAt).getTime() : Date.now(),
        };

        // If duplicate exists, preserve 'sent' status if already sent
        if (uniqueMap.has(phoneKey)) {
          const existing = uniqueMap.get(phoneKey)!;
          if (contactObj.messagingStatus === 'sent' || existing.messagingStatus === 'sent') {
            contactObj.messagingStatus = 'sent';
          }
        }

        uniqueMap.set(phoneKey, contactObj);
      });

      return { status: 'ok', contacts: Array.from(uniqueMap.values()) };
    }
  } catch {
    // Network failure
  }
  return { status: 'error', contacts: [] };
}

/**
 * Fetches contacts from Google Sheets via Google Apps Script Web App.
 */
export async function fetchContactsFromGoogleSheets(webAppUrl: string): Promise<Contact[]> {
  const res = await fetchContactsWithStatusFromGoogleSheets(webAppUrl);
  return res.contacts;
}

/**
 * Sends active campaign session and queue items to Google Sheets for cross-browser synchronization.
 */
export async function syncSessionToGoogleSheets(
  webAppUrl: string,
  session: CampaignSession | null,
  queue: QueueItem[]
): Promise<SyncResponse> {
  if (!webAppUrl || !webAppUrl.trim()) return { success: false };

  const payload = {
    action: 'sync_session',
    timestamp: new Date().toISOString(),
    session: session
      ? {
          id: session.id,
          name: session.name,
          templateContent: session.templateContent,
          currentIndex: session.currentIndex,
          status: session.status,
          totalCount: session.totalCount,
          updatedAt: session.updatedAt || Date.now(),
        }
      : null,
    queue: queue.map((q) => ({
      id: q.id,
      sessionId: q.sessionId,
      contactId: q.contactId,
      contactName: q.contactName,
      contactPhone: q.contactPhone,
      renderedMessage: q.renderedMessage,
      status: q.status,
      attemptCount: q.attemptCount,
      lastAttemptAt: q.lastAttemptAt,
      skipReason: q.skipReason,
    })),
  };

  const res = await postToAppsScript(webAppUrl, payload);
  if (!res.ok) return res.response;

  return {
    success: res.data.status === 'success' || res.data.success === true,
    message: res.data.message || 'تمت مزامنة الجلسة مع Google Sheets بنجاح',
  };
}

/**
 * Fetches the active campaign session and queue from Google Sheets.
 */
export async function fetchSessionFromGoogleSheets(
  webAppUrl: string
): Promise<{ status: 'ok' | 'error'; session: CampaignSession | null; queue: QueueItem[] }> {
  if (!webAppUrl || !webAppUrl.trim()) {
    return { status: 'error', session: null, queue: [] };
  }

  try {
    const url = `${webAppUrl.trim()}${webAppUrl.includes('?') ? '&' : '?'}action=get_session`;
    const response = await fetch(url);
    if (response.ok === false) {
      return { status: 'error', session: null, queue: [] };
    }
    const text = await response.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      return { status: 'error', session: null, queue: [] };
    }

    if (data && data.session && data.session.id) {
      const rawSession = data.session;
      const parsedSession: CampaignSession = {
        id: rawSession.id,
        name: rawSession.name || 'Campaign',
        templateContent: rawSession.templateContent || '',
        currentIndex: typeof rawSession.currentIndex === 'number' ? rawSession.currentIndex : 0,
        status: rawSession.status || 'running',
        totalCount: typeof rawSession.totalCount === 'number' ? rawSession.totalCount : 0,
        createdAt: rawSession.createdAt || Date.now(),
        updatedAt: rawSession.updatedAt || Date.now(),
      };

      const parsedQueue: QueueItem[] = Array.isArray(data.queue)
        ? data.queue.map((q: any) => ({
            id: q.id || `q_${parsedSession.id}_${Math.random()}`,
            sessionId: parsedSession.id,
            contactId: q.contactId || '',
            contactName: q.contactName || '',
            contactPhone: q.contactPhone || '',
            renderedMessage: q.renderedMessage || '',
            status: q.status || 'pending',
            attemptCount: q.attemptCount || 0,
            lastAttemptAt: q.lastAttemptAt,
            skipReason: q.skipReason,
          }))
        : [];

      return { status: 'ok', session: parsedSession, queue: parsedQueue };
    }

    return { status: 'ok', session: null, queue: [] };
  } catch {
    return { status: 'error', session: null, queue: [] };
  }
}

/**
 * Clears the active session and queue in Google Sheets.
 */
export async function clearSessionFromGoogleSheets(webAppUrl: string): Promise<SyncResponse> {
  if (!webAppUrl || !webAppUrl.trim()) return { success: false };

  const payload = {
    action: 'clear_session',
    timestamp: new Date().toISOString(),
  };

  const res = await postToAppsScript(webAppUrl, payload);
  if (!res.ok) return res.response;

  return {
    success: res.data.status === 'success' || res.data.success === true,
    message: res.data.message || 'تم مسح الجلسة من Google Sheets بنجاح',
  };
}

/**
 * Sends templates to Google Sheets for cross-device synchronization.
 */
export async function syncTemplatesToGoogleSheets(
  webAppUrl: string,
  templates: MessageTemplate[]
): Promise<SyncResponse> {
  if (!webAppUrl || !webAppUrl.trim()) return { success: false };

  const payload = {
    action: 'sync_templates',
    timestamp: new Date().toISOString(),
    templates: templates.map((t) => ({
      id: t.id,
      title: t.title || '',
      content: t.content || '',
      category: t.category || 'عام',
      createdAt: t.createdAt || Date.now(),
      updatedAt: t.updatedAt || Date.now(),
    })),
  };

  const res = await postToAppsScript(webAppUrl, payload);
  if (!res.ok) return res.response;

  return {
    success: res.data.status === 'success' || res.data.success === true,
    message: res.data.message || 'تمت مزامنة القوالب مع Google Sheets بنجاح',
    syncedCount: templates.length,
  };
}

/**
 * Fetches saved templates from Google Sheets.
 */
export async function fetchTemplatesFromGoogleSheets(
  webAppUrl: string
): Promise<MessageTemplate[]> {
  if (!webAppUrl || !webAppUrl.trim()) return [];

  try {
    const url = `${webAppUrl.trim()}${webAppUrl.includes('?') ? '&' : '?'}action=get_templates`;
    const response = await fetch(url);
    if (response.ok === false) return [];
    const text = await response.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      return [];
    }

    if (data && Array.isArray(data.templates)) {
      return data.templates.map((t: any) => ({
        id: String(t.id || `tmpl_${Date.now()}`),
        title: String(t.title || 'قالب'),
        content: String(t.content || ''),
        category: String(t.category || 'عام'),
        createdAt: Number(t.createdAt) || Date.now(),
        updatedAt: Number(t.updatedAt) || Date.now(),
      }));
    }
  } catch {
    // Ignore network errors silently
  }

  return [];
}

/**
 * Deletes a template from Google Sheets by ID.
 */
export async function deleteTemplateFromGoogleSheets(
  webAppUrl: string,
  templateId: string
): Promise<SyncResponse> {
  if (!webAppUrl || !webAppUrl.trim()) return { success: false };

  const payload = {
    action: 'delete_template',
    id: templateId,
    timestamp: new Date().toISOString(),
  };

  const res = await postToAppsScript(webAppUrl, payload);
  if (!res.ok) return res.response;

  return {
    success: res.data.status === 'success' || res.data.success === true,
    message: res.data.message || 'تم حذف القالب من Google Sheets بنجاح',
  };
}
