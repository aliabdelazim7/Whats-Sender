import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  syncToGoogleSheets,
  replaceAllGoogleSheetsContacts,
  clearGoogleSheetsContacts,
  deleteGoogleSheetsContact,
  fetchContactsFromGoogleSheets,
  syncSessionToGoogleSheets,
  fetchSessionFromGoogleSheets,
  clearSessionFromGoogleSheets,
  syncTemplatesToGoogleSheets,
  fetchTemplatesFromGoogleSheets,
  deleteTemplateFromGoogleSheets,
} from '../lib/sheets';
import { Contact, CampaignSession, QueueItem, MessageTemplate } from '../types';

const mockContact: Contact = {
  id: 'c1',
  name: 'Ahmed',
  originalPhone: '01012345678',
  normalizedPhone: '201012345678',
  internationalPhone: '+20 10 1234 5678',
  isValidPhone: true,
  phoneStatus: 'valid',
  customFields: {},
  messagingStatus: 'unsent',
  createdAt: 1700000000000,
};

describe('Google Sheets Two-Way Sync Module', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('sends replace_all_contacts payload correctly', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      json: async () => ({ status: 'success', syncedCount: 1 }),
    } as any);

    const result = await replaceAllGoogleSheetsContacts('https://mock-script.com/exec', [mockContact]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, options] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://mock-script.com/exec');
    expect(options?.method).toBe('POST');
    const body = JSON.parse(options?.body as string);
    expect(body.action).toBe('replace_all_contacts');
    expect(body.contacts.length).toBe(1);
    expect(body.contacts[0].normalizedPhone).toBe('201012345678');
    expect(result.success).toBe(true);
  });

  it('sends sync_contacts payload correctly', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      json: async () => ({ status: 'success', syncedCount: 1 }),
    } as any);

    const result = await syncToGoogleSheets('https://mock-script.com/exec', [mockContact]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, options] = fetchSpy.mock.calls[0];
    const body = JSON.parse(options?.body as string);
    expect(body.action).toBe('sync_contacts');
    expect(result.success).toBe(true);
  });

  it('sends clear_contacts payload correctly', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      json: async () => ({ status: 'success', message: 'Contacts cleared' }),
    } as any);

    const result = await clearGoogleSheetsContacts('https://mock-script.com/exec');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, options] = fetchSpy.mock.calls[0];
    const body = JSON.parse(options?.body as string);
    expect(body.action).toBe('clear_contacts');
    expect(result.success).toBe(true);
  });

  it('sends delete_contact payload with id and phone', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      json: async () => ({ status: 'success', deletedCount: 1 }),
    } as any);

    const result = await deleteGoogleSheetsContact('https://mock-script.com/exec', 'c1', '201012345678');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, options] = fetchSpy.mock.calls[0];
    const body = JSON.parse(options?.body as string);
    expect(body.action).toBe('delete_contact');
    expect(body.id).toBe('c1');
    expect(body.phone).toBe('201012345678');
    expect(result.success).toBe(true);
  });

  it('fetches contacts and maps normalized phone properly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      text: async () =>
        JSON.stringify({
          status: 'success',
          contacts: [
            {
              id: 'c1',
              name: 'Mohamed',
              originalPhone: '01099998888',
              normalizedPhone: '201099998888',
              internationalPhone: '+20 10 9999 8888',
              isValid: true,
              status: 'valid',
              messagingStatus: 'sent',
            },
          ],
        }),
    } as any);

    const contacts = await fetchContactsFromGoogleSheets('https://mock-script.com/exec');
    expect(contacts.length).toBe(1);
    expect(contacts[0].name).toBe('Mohamed');
    expect(contacts[0].normalizedPhone).toBe('201099998888');
    expect(contacts[0].messagingStatus).toBe('sent');
  });

  it('syncs active campaign session and queue to Google Sheets', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      json: async () => ({ status: 'success' }),
    } as any);

    const mockSession: CampaignSession = {
      id: 's1',
      name: 'Campaign 1',
      templateContent: 'Hello',
      totalCount: 1,
      currentIndex: 0,
      status: 'running',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    };

    const mockQueue: QueueItem[] = [
      {
        id: 'q1',
        sessionId: 's1',
        contactId: 'c1',
        contactName: 'Ahmed',
        contactPhone: '201012345678',
        renderedMessage: 'Hello',
        status: 'pending',
        attemptCount: 0,
      },
    ];

    const result = await syncSessionToGoogleSheets('https://mock-script.com/exec', mockSession, mockQueue);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, options] = fetchSpy.mock.calls[0];
    const body = JSON.parse(options?.body as string);
    expect(body.action).toBe('sync_session');
    expect(body.session.id).toBe('s1');
    expect(body.queue.length).toBe(1);
    expect(result.success).toBe(true);
  });

  it('fetches remote active session and queue successfully', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      text: async () =>
        JSON.stringify({
          status: 'success',
          session: {
            id: 's1',
            name: 'Remote Campaign',
            templateContent: 'Hi',
            currentIndex: 1,
            status: 'running',
            totalCount: 2,
            updatedAt: 1700000000000,
          },
          queue: [
            {
              id: 'q1',
              contactId: 'c1',
              contactName: 'Sami',
              contactPhone: '966501112233',
              renderedMessage: 'Hi Sami',
              status: 'confirmed_sent',
              attemptCount: 1,
            },
          ],
        }),
    } as any);

    const data = await fetchSessionFromGoogleSheets('https://mock-script.com/exec');
    expect(data.status).toBe('ok');
    expect(data.session).not.toBeNull();
    expect(data.session?.name).toBe('Remote Campaign');
    expect(data.session?.currentIndex).toBe(1);
    expect(data.queue.length).toBe(1);
    expect(data.queue[0].status).toBe('confirmed_sent');
  });

  it('returns status ok with null session when remote has no active session', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      text: async () => JSON.stringify({ status: 'success', session: null, queue: [] }),
    } as any);

    const data = await fetchSessionFromGoogleSheets('https://mock-script.com/exec');
    expect(data.status).toBe('ok');
    expect(data.session).toBeNull();
    expect(data.queue).toEqual([]);
  });

  it('returns status error from fetchSessionFromGoogleSheets on network failure, HTTP error, or missing URL', async () => {
    const missingUrl = await fetchSessionFromGoogleSheets('');
    expect(missingUrl.status).toBe('error');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 500,
    } as any);
    const httpErr = await fetchSessionFromGoogleSheets('https://mock-script.com/exec');
    expect(httpErr.status).toBe('error');

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network down'));
    const netErr = await fetchSessionFromGoogleSheets('https://mock-script.com/exec');
    expect(netErr.status).toBe('error');
  });

  it('returns success: false from POST sync helpers on network failure or HTTP error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Offline'));
    const netFail = await syncToGoogleSheets('https://mock-script.com/exec', [mockContact]);
    expect(netFail.success).toBe(false);
    expect(netFail.message).toBe('Offline');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 503,
    } as any);
    const httpFail = await syncToGoogleSheets('https://mock-script.com/exec', [mockContact]);
    expect(httpFail.success).toBe(false);
    expect(httpFail.message).toContain('503');
  });

  it('clears active session in Google Sheets', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      json: async () => ({ status: 'success', message: 'Session cleared' }),
    } as any);

    const result = await clearSessionFromGoogleSheets('https://mock-script.com/exec');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, options] = fetchSpy.mock.calls[0];
    const body = JSON.parse(options?.body as string);
    expect(body.action).toBe('clear_session');
    expect(result.success).toBe(true);
  });

  it('sends sync_templates payload correctly with category', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      json: async () => ({ status: 'success', syncedCount: 2 }),
    } as any);

    const mockTemplates: MessageTemplate[] = [
      { id: 't1', title: 'عرض العيادات', content: 'مرحبا دكتور {{name}}', category: 'عيادات', createdAt: 1, updatedAt: 2 },
      { id: 't2', title: 'عرض الملابس', content: 'خصم خاص {{name}}', category: 'ملابس وأحذية', createdAt: 1, updatedAt: 2 },
    ];

    const result = await syncTemplatesToGoogleSheets('https://mock-script.com/exec', mockTemplates);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, options] = fetchSpy.mock.calls[0];
    const body = JSON.parse(options?.body as string);
    expect(body.action).toBe('sync_templates');
    expect(body.templates.length).toBe(2);
    expect(body.templates[0].category).toBe('عيادات');
    expect(body.templates[1].category).toBe('ملابس وأحذية');
    expect(result.success).toBe(true);
  });

  it('fetches templates from Google Sheets', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      text: async () =>
        JSON.stringify({
          status: 'success',
          templates: [
            { id: 't1', title: 'عيادات', content: 'أهلاً {{name}}', category: 'عيادات', createdAt: 100, updatedAt: 200 },
          ],
        }),
    } as any);

    const templates = await fetchTemplatesFromGoogleSheets('https://mock-script.com/exec');
    expect(templates.length).toBe(1);
    expect(templates[0].title).toBe('عيادات');
    expect(templates[0].category).toBe('عيادات');
  });

  it('deletes a template from Google Sheets', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      json: async () => ({ status: 'success' }),
    } as any);

    const result = await deleteTemplateFromGoogleSheets('https://mock-script.com/exec', 't1');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, options] = fetchSpy.mock.calls[0];
    const body = JSON.parse(options?.body as string);
    expect(body.action).toBe('delete_template');
    expect(body.id).toBe('t1');
    expect(result.success).toBe(true);
  });

  it('accurately resolves countryCode when fetching contacts from Google Sheets without countryCode column', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      text: async () =>
        JSON.stringify({
          status: 'success',
          contacts: [
            { id: 'c_sa', name: 'سعودي', originalPhone: '966535547623', normalizedPhone: '966535547623' },
            { id: 'c_eg', name: 'مصري', originalPhone: '01012345678', normalizedPhone: '201012345678' },
            { id: 'c_ae', name: 'إماراتي', originalPhone: '971501234567', normalizedPhone: '971501234567' },
          ],
        }),
    } as any);

    const contacts = await fetchContactsFromGoogleSheets('https://mock-script.com/exec');
    expect(contacts.length).toBe(3);
    expect(contacts[0].countryCode).toBe('SA');
    expect(contacts[1].countryCode).toBe('EG');
    expect(contacts[2].countryCode).toBe('AE');
  });
});
