import React, { useState, useEffect, useRef } from 'react';
import { SettingsProvider } from './context/SettingsContext';
import { Navbar } from './components/Navbar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardView } from './features/dashboard/DashboardView';
import { ContactsView } from './features/contacts/ContactsView';
import { MessageComposer } from './features/templates/MessageComposer';
import { SessionsView } from './features/campaigns/SessionsView';
import { ReportsView } from './features/reports/ReportsView';
import { SettingsView } from './features/settings/SettingsView';
import { ImportModal } from './features/imports/ImportModal';

import {
  Contact,
  MessageTemplate,
  CampaignSession,
  QueueItem,
} from './types';
import {
  getAllContacts,
  saveContacts,
  deleteContact,
  clearAllContacts,
  getAllTemplates,
  saveTemplate,
  deleteTemplate,
  getLatestSession,
  saveSession,
  deleteSession,
  clearAllSessions,
  getQueueItems,
  saveQueueItems,
  updateQueueItem,
  clearAllData,
  getSettings,
  getSavedCategories,
  saveCategories,
} from './lib/storage';
import { renderTemplate } from './lib/template';
import {
  fetchContactsFromGoogleSheets,
  fetchContactsWithStatusFromGoogleSheets,
  syncToGoogleSheets,
  replaceAllGoogleSheetsContacts,
  clearGoogleSheetsContacts,
  deleteGoogleSheetsContact,
  syncSessionToGoogleSheets,
  fetchSessionFromGoogleSheets,
  clearSessionFromGoogleSheets,
  syncTemplatesToGoogleSheets,
  fetchTemplatesFromGoogleSheets,
  deleteTemplateFromGoogleSheets,
} from './lib/sheets';

export function AppContent() {
  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [isImportOpen, setIsImportOpen] = useState(false);

  // App Data State
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [session, setSession] = useState<CampaignSession | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [categories, setCategories] = useState<string[]>(() => getSavedCategories());
  const [composerPreset, setComposerPreset] = useState<{
    category?: string;
    country?: string;
    status?: 'unsent' | 'all' | 'sent' | 'skipped';
    targetIds?: string[];
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Refs to prevent overlapping syncs and stale closures
  const isSyncingRef = useRef(false);
  const isClearingRef = useRef(false);
  const contactsRef = useRef<Contact[]>(contacts);
  const templatesRef = useRef<MessageTemplate[]>(templates);
  const sessionRef = useRef<CampaignSession | null>(session);
  const queueRef = useRef<QueueItem[]>(queue);
  const categoriesRef = useRef<string[]>(categories);

  useEffect(() => {
    contactsRef.current = contacts;
    templatesRef.current = templates;
    sessionRef.current = session;
    queueRef.current = queue;
    categoriesRef.current = categories;
  }, [contacts, templates, session, queue, categories]);

  // Remote synchronization function for contacts and active campaign sessions
  const refreshRemoteData = async () => {
    const settings = getSettings();
    if (!settings.googleAppsScriptUrl || isSyncingRef.current || isClearingRef.current) return;

    isSyncingRef.current = true;
    try {
      // 1. Fetch remote contacts
      const remoteContactsRes = await fetchContactsWithStatusFromGoogleSheets(
        settings.googleAppsScriptUrl
      );
      if (isClearingRef.current) return;

      if (remoteContactsRes.status === 'ok') {
        const remoteContacts = remoteContactsRes.contacts;
        if (remoteContacts.length === 0 && contactsRef.current.length > 0) {
          // Remote sheet was explicitly cleared from another device/browser
          contactsRef.current = [];
          setContacts([]);
          await clearAllContacts().catch(() => {});
        } else if (remoteContacts.length > 0) {
          const map = new Map<string, Contact>();
          remoteContacts.forEach((c) => map.set(c.normalizedPhone || c.id, c));
          contactsRef.current.forEach((c) => {
            const key = c.normalizedPhone || c.id;
            const remote = map.get(key);
            if (remote) {
              map.set(key, {
                ...remote,
                category: c.category || remote.category,
                excludedFromSession:
                  c.excludedFromSession !== undefined
                    ? c.excludedFromSession
                    : remote.excludedFromSession,
                messagingStatus:
                  c.messagingStatus && c.messagingStatus !== 'unsent'
                    ? c.messagingStatus
                    : remote.messagingStatus,
                sentAt: c.sentAt ?? remote.sentAt,
              });
            } else if (c.messagingStatus === 'sent') {
              map.set(key, c);
            }
          });
          const merged = Array.from(map.values());
          contactsRef.current = merged;
          setContacts(merged);
          await saveContacts(merged).catch(() => {});
        }
      }

      // 2. Fetch remote active session & queue
      const remoteSessionData = await fetchSessionFromGoogleSheets(settings.googleAppsScriptUrl);
      if (
        remoteSessionData.status === 'ok' &&
        remoteSessionData.session &&
        remoteSessionData.queue &&
        remoteSessionData.queue.length > 0
      ) {
        const prevSession = sessionRef.current;
        if (!prevSession || remoteSessionData.session.updatedAt >= (prevSession.updatedAt || 0)) {
          sessionRef.current = remoteSessionData.session;
          queueRef.current = remoteSessionData.queue;
          setSession(remoteSessionData.session);
          setQueue(remoteSessionData.queue);
          await saveSession(remoteSessionData.session).catch(() => {});
          await saveQueueItems(remoteSessionData.queue).catch(() => {});
        }
      } else if (remoteSessionData.status === 'ok' && !remoteSessionData.session) {
        // If remote explicitly cleared the session, sync locally
        const prev = sessionRef.current;
        if (prev && prev.status !== 'completed') {
          sessionRef.current = null;
          queueRef.current = [];
          setSession(null);
          setQueue([]);
          await deleteSession(prev.id).catch(() => {});
        }
      }

      // 3. Fetch remote templates
      const remoteTemplates = await fetchTemplatesFromGoogleSheets(settings.googleAppsScriptUrl);
      if (remoteTemplates && remoteTemplates.length > 0) {
        const map = new Map<string, MessageTemplate>();
        templatesRef.current.forEach((t) => map.set(t.id, t));
        const toSave: MessageTemplate[] = [];
        remoteTemplates.forEach((t) => {
          const existing = map.get(t.id);
          if (!existing || t.updatedAt >= (existing.updatedAt || 0)) {
            map.set(t.id, t);
            toSave.push(t);
          }
        });
        const mergedTemplates = Array.from(map.values());
        templatesRef.current = mergedTemplates;
        setTemplates(mergedTemplates);
        for (const t of toSave) {
          await saveTemplate(t).catch(() => {});
        }
      }
    } catch (err) {
      console.warn('Background sync error:', err);
    } finally {
      isSyncingRef.current = false;
    }
  };

  // Load persisted records on startup
  useEffect(() => {
    async function loadData() {
      try {
        const storedContacts = await getAllContacts();
        const storedTemplates = await getAllTemplates();
        const latestSession = await getLatestSession();

        contactsRef.current = storedContacts;
        templatesRef.current = storedTemplates;
        setContacts(storedContacts);
        setTemplates(storedTemplates);

        if (latestSession) {
          sessionRef.current = latestSession;
          setSession(latestSession);
          const queueItems = await getQueueItems(latestSession.id);
          queueRef.current = queueItems;
          setQueue(queueItems);
        }

        // Pull latest updates from remote Google Sheets in background
        refreshRemoteData().catch(() => {});
      } catch (err) {
        console.error('Failed to load initial data from IndexedDB:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  // Continuous auto-sync on window focus and periodic interval
  useEffect(() => {
    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshRemoteData();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshRemoteData();
      }
    }, 12000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
      clearInterval(interval);
    };
  }, []);

  // Contact Handlers
  const handleImportComplete = async (newContacts: Contact[]) => {
    const currentContacts = contactsRef.current;
    const isFirstBatch = currentContacts.length === 0;
    const existingPhones = new Set(
      currentContacts.map((c) => c.normalizedPhone).filter(Boolean)
    );
    const uniqueNewContacts: Contact[] = [];
    for (const contact of newContacts) {
      if (contact.normalizedPhone) {
        if (existingPhones.has(contact.normalizedPhone)) {
          continue;
        }
        existingPhones.add(contact.normalizedPhone);
      }
      uniqueNewContacts.push(contact);
    }
    if (uniqueNewContacts.length === 0) return;

    const updated = [...currentContacts, ...uniqueNewContacts];
    contactsRef.current = updated;
    setContacts(updated);
    await saveContacts(uniqueNewContacts);

    // Auto-backup to Google Sheets in background
    const settings = getSettings();
    if (settings.googleAppsScriptUrl) {
      if (isFirstBatch) {
        replaceAllGoogleSheetsContacts(settings.googleAppsScriptUrl, uniqueNewContacts).catch((err) =>
          console.warn('Background auto-backup replace failed:', err)
        );
      } else {
        syncToGoogleSheets(settings.googleAppsScriptUrl, uniqueNewContacts).catch((err) =>
          console.warn('Background auto-backup to Google Sheets failed:', err)
        );
      }
    }
  };

  const handleSyncFromSheets = async () => {
    const settings = getSettings();
    if (!settings.googleAppsScriptUrl) {
      throw new Error('يرجى تحديد رابط Google Apps Script في الإعدادات أولاً');
    }
    const remoteContacts = await fetchContactsFromGoogleSheets(settings.googleAppsScriptUrl);
    if (!remoteContacts || remoteContacts.length === 0) {
      contactsRef.current = [];
      setContacts([]);
      await clearAllContacts();
      return;
    }
    contactsRef.current = remoteContacts;
    setContacts(remoteContacts);
    await clearAllContacts();
    await saveContacts(remoteContacts);
  };

  const handleDeleteContact = async (id: string) => {
    const target = contactsRef.current.find((c) => c.id === id);
    const updated = contactsRef.current.filter((c) => c.id !== id);
    contactsRef.current = updated;
    setContacts(updated);
    await deleteContact(id);

    const settings = getSettings();
    if (settings.googleAppsScriptUrl && target) {
      deleteGoogleSheetsContact(
        settings.googleAppsScriptUrl,
        target.id,
        target.normalizedPhone || target.originalPhone
      ).catch((err) =>
        console.warn('Failed to delete contact from remote Google Sheets:', err)
      );
    }
  };

  const handleClearAllContacts = async () => {
    isClearingRef.current = true;
    try {
      contactsRef.current = [];
      setContacts([]);
      await clearAllContacts();

      const settings = getSettings();
      if (settings.googleAppsScriptUrl) {
        const res = await clearGoogleSheetsContacts(settings.googleAppsScriptUrl);
        if (!res.success) {
          throw new Error(res.message || 'فشل مسح جهات الاتصال من Google Sheets');
        }
      }
    } finally {
      isClearingRef.current = false;
    }
  };

  const handleBulkUpdateCategory = async (ids: string[], newCategory: string) => {
    const trimmed = newCategory.trim();
    if (!trimmed || ids.length === 0) return;
    handleAddCategory(trimmed);
    const idSet = new Set(ids);
    const updatedContacts: Contact[] = [];
    const nextAll = contactsRef.current.map((c) => {
      if (!idSet.has(c.id)) return c;
      const u = { ...c, category: trimmed };
      updatedContacts.push(u);
      return u;
    });
    contactsRef.current = nextAll;
    setContacts(nextAll);
    if (updatedContacts.length > 0) {
      await saveContacts(updatedContacts);
      const settings = getSettings();
      if (settings.googleAppsScriptUrl) {
        syncToGoogleSheets(settings.googleAppsScriptUrl, updatedContacts).catch(() => {});
      }
    }
  };

  const handleBulkDeleteContacts = async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const remaining = contactsRef.current.filter((c) => !idSet.has(c.id));
    contactsRef.current = remaining;
    setContacts(remaining);
    for (const id of ids) {
      await deleteContact(id);
    }
    const settings = getSettings();
    if (settings.googleAppsScriptUrl) {
      replaceAllGoogleSheetsContacts(settings.googleAppsScriptUrl, remaining).catch((err) =>
        console.warn('Failed to sync bulk delete to Google Sheets:', err)
      );
    }
  };

  const handleToggleExcludeContact = async (id: string) => {
    const updated = contactsRef.current.map((c) =>
      c.id === id ? { ...c, excludedFromSession: !c.excludedFromSession } : c
    );
    contactsRef.current = updated;
    setContacts(updated);
    const target = updated.find((c) => c.id === id);
    if (target) {
      await saveContacts([target]);
      const settings = getSettings();
      if (settings.googleAppsScriptUrl) {
        syncToGoogleSheets(settings.googleAppsScriptUrl, [target]).catch(() => {});
      }
    }
  };

  const handleUpdateContactCategory = async (id: string, newCategory: string) => {
    const updated = contactsRef.current.map((c) =>
      c.id === id ? { ...c, category: newCategory } : c
    );
    contactsRef.current = updated;
    setContacts(updated);
    const target = updated.find((c) => c.id === id);
    if (target) {
      await saveContacts([target]);
      const settings = getSettings();
      if (settings.googleAppsScriptUrl) {
        syncToGoogleSheets(settings.googleAppsScriptUrl, [target]).catch(() => {});
      }
    }
  };

  const handleAddCategory = (cat: string) => {
    if (!cat || !cat.trim()) return;
    const trimmed = cat.trim();
    if (!categoriesRef.current.includes(trimmed)) {
      const next = [...categoriesRef.current, trimmed];
      categoriesRef.current = next;
      setCategories(next);
      saveCategories(next);
    }
  };

  // Template Handlers
  const handleSaveTemplate = async (template: MessageTemplate) => {
    const exists = templatesRef.current.find((t) => t.id === template.id);
    const updated = exists
      ? templatesRef.current.map((t) => (t.id === template.id ? template : t))
      : [template, ...templatesRef.current];
    templatesRef.current = updated;
    setTemplates(updated);
    await saveTemplate(template);

    // Sync to Google Sheets
    const settings = getSettings();
    if (settings.googleAppsScriptUrl) {
      syncTemplatesToGoogleSheets(settings.googleAppsScriptUrl, updated).catch((err) =>
        console.warn('Failed to sync templates to Google Sheets:', err)
      );
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    const updated = templatesRef.current.filter((t) => t.id !== id);
    templatesRef.current = updated;
    setTemplates(updated);
    await deleteTemplate(id);

    // Sync deletion to Google Sheets
    const settings = getSettings();
    if (settings.googleAppsScriptUrl) {
      deleteTemplateFromGoogleSheets(settings.googleAppsScriptUrl, id).catch((err) =>
        console.warn('Failed to delete template from Google Sheets:', err)
      );
    }
  };

  // Session Handlers
  const handleStartSession = async (
    templateContent: string,
    targetContacts?: Contact[]
  ) => {
    const validRecipients = targetContacts && targetContacts.length > 0
      ? targetContacts.filter((c) => c.isValidPhone && !c.excludedFromSession)
      : contacts.filter((c) => c.isValidPhone && !c.excludedFromSession && c.messagingStatus !== 'sent');

    if (validRecipients.length === 0) return;

    const sessionId = `session_${Date.now()}`;
    const newSession: CampaignSession = {
      id: sessionId,
      name: `Campaign ${new Date().toLocaleDateString()}`,
      templateContent,
      totalCount: validRecipients.length,
      currentIndex: 0,
      status: 'running',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const newQueue: QueueItem[] = validRecipients.map((c, idx) => {
      const render = renderTemplate(templateContent, c);
      return {
        id: `q_${sessionId}_${idx}`,
        sessionId,
        contactId: c.id,
        contactName: c.name,
        contactPhone: c.normalizedPhone,
        renderedMessage: render.renderedText,
        status: 'pending',
        attemptCount: 0,
      };
    });

    sessionRef.current = newSession;
    queueRef.current = newQueue;
    setSession(newSession);
    setQueue(newQueue);
    await saveSession(newSession);
    await saveQueueItems(newQueue);
    setCurrentTab('sessions');

    // Auto-sync active campaign session to Google Sheets for cross-browser parity
    const settings = getSettings();
    if (settings.googleAppsScriptUrl) {
      syncSessionToGoogleSheets(settings.googleAppsScriptUrl, newSession, newQueue).catch((err) =>
        console.warn('Background sync session failed:', err)
      );
    }
  };

  const handleUpdateQueueItem = async (item: QueueItem) => {
    const updatedQueue = queueRef.current.map((q) => (q.id === item.id ? item : q));
    queueRef.current = updatedQueue;
    setQueue(updatedQueue);
    await updateQueueItem(item);

    // Bump session.updatedAt on queue item updates
    let latestSession = sessionRef.current;
    if (latestSession) {
      latestSession = {
        ...latestSession,
        updatedAt: Date.now(),
      };
      sessionRef.current = latestSession;
      setSession(latestSession);
      await saveSession(latestSession);
    }

    // Synchronize contact's messagingStatus
    if (item.status === 'confirmed_sent' || item.status === 'skipped') {
      const targetContact = contactsRef.current.find((c) => c.id === item.contactId);
      if (targetContact) {
        const updatedContact: Contact = {
          ...targetContact,
          messagingStatus: item.status === 'confirmed_sent' ? 'sent' : 'skipped',
          sentAt: item.status === 'confirmed_sent' ? Date.now() : targetContact.sentAt,
        };
        const newContactsList = contactsRef.current.map((c) =>
          c.id === item.contactId ? updatedContact : c
        );
        contactsRef.current = newContactsList;
        setContacts(newContactsList);
        await saveContacts([updatedContact]);

        // Auto-push status update to Google Sheets immediately in background
        const settings = getSettings();
        if (settings.googleAppsScriptUrl) {
          syncToGoogleSheets(settings.googleAppsScriptUrl, [updatedContact]).catch(() => {});
        }
      }
    }

    // Auto-sync active queue progress to Google Sheets
    const settings = getSettings();
    if (settings.googleAppsScriptUrl && latestSession) {
      syncSessionToGoogleSheets(settings.googleAppsScriptUrl, latestSession, updatedQueue).catch(() => {});
    }
  };

  const handleUpdateSession = async (updatedSession: CampaignSession) => {
    const bumpedSession: CampaignSession = {
      ...updatedSession,
      updatedAt: Date.now(),
    };
    sessionRef.current = bumpedSession;
    setSession(bumpedSession);
    await saveSession(bumpedSession);

    const settings = getSettings();
    if (settings.googleAppsScriptUrl) {
      syncSessionToGoogleSheets(settings.googleAppsScriptUrl, bumpedSession, queueRef.current).catch(() => {});
    }
  };

  const handleResetSession = async () => {
    if (!window.confirm('هل أنت متأكد من رغبتك في إنهاء جلسة المراسلة الحالية؟')) {
      return;
    }

    try {
      if (sessionRef.current) {
        await deleteSession(sessionRef.current.id);
      } else {
        await clearAllSessions();
      }
    } catch (e) {
      console.error('Failed to delete session from IndexedDB:', e);
    }

    sessionRef.current = null;
    queueRef.current = [];
    setSession(null);
    setQueue([]);
    setCurrentTab('composer');

    // Clear active session from Google Sheets
    const settings = getSettings();
    if (settings.googleAppsScriptUrl) {
      clearSessionFromGoogleSheets(settings.googleAppsScriptUrl).catch((err) =>
        console.warn('Failed to clear remote session:', err)
      );
    }
  };

  const handleRestartSession = async () => {
    if (!sessionRef.current || queueRef.current.length === 0) return;
    if (!window.confirm('هل تريد إعادة بدء الجلسة الحالية من أول رقم؟')) {
      return;
    }

    const resetQueue: QueueItem[] = queueRef.current.map((q) => ({
      ...q,
      status: 'pending',
      attemptCount: 0,
      skipReason: undefined,
    }));
    const resetSession: CampaignSession = {
      ...sessionRef.current,
      currentIndex: 0,
      status: 'running',
      updatedAt: Date.now(),
    };

    sessionRef.current = resetSession;
    queueRef.current = resetQueue;
    setSession(resetSession);
    setQueue(resetQueue);
    await saveSession(resetSession);
    await saveQueueItems(resetQueue);

    const settings = getSettings();
    if (settings.googleAppsScriptUrl) {
      syncSessionToGoogleSheets(settings.googleAppsScriptUrl, resetSession, resetQueue).catch(() => {});
    }
  };

  const handleClearAllLocalData = async () => {
    await clearAllData();
    contactsRef.current = [];
    templatesRef.current = [];
    sessionRef.current = null;
    queueRef.current = [];
    setContacts([]);
    setTemplates([]);
    setSession(null);
    setQueue([]);

    const settings = getSettings();
    if (settings.googleAppsScriptUrl) {
      clearGoogleSheetsContacts(settings.googleAppsScriptUrl).catch((err) =>
        console.warn('Failed to clear remote Google Sheets on data wipe:', err)
      );
      clearSessionFromGoogleSheets(settings.googleAppsScriptUrl).catch((err) =>
        console.warn('Failed to clear remote session on data wipe:', err)
      );
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900 text-slate-500">
        <p className="text-sm font-medium animate-pulse">جاري تحميل البيانات المحلية... / Loading local data...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors">
      <Navbar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        sessionCount={
          queue.filter(
            (q) => q.status === 'pending' || q.status === 'opened' || q.status === 'ready'
          ).length
        }
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 pb-24 md:pb-8">
        {currentTab === 'dashboard' && (
          <DashboardView
            contacts={contacts}
            session={session}
            queue={queue}
            onOpenImport={() => setIsImportOpen(true)}
            onNavigateTab={setCurrentTab}
            onResetSession={handleResetSession}
          />
        )}

        {currentTab === 'contacts' && (
          <ContactsView
            contacts={contacts}
            onDeleteContact={handleDeleteContact}
            onClearAll={handleClearAllContacts}
            onOpenImport={() => setIsImportOpen(true)}
            onToggleExclude={handleToggleExcludeContact}
            onSyncFromSheets={handleSyncFromSheets}
            onUpdateContactCategory={handleUpdateContactCategory}
            onBulkUpdateCategory={handleBulkUpdateCategory}
            onBulkDeleteContacts={handleBulkDeleteContacts}
            onAddCategory={handleAddCategory}
            onSendToSegment={(preset) => {
              setComposerPreset(preset);
              setCurrentTab('composer');
            }}
            existingCategories={categories}
          />
        )}

        {currentTab === 'composer' && (
          <MessageComposer
            contacts={contacts}
            templates={templates}
            existingCategories={categories}
            initialPreset={composerPreset}
            onClearPreset={() => setComposerPreset(null)}
            onAddCategory={handleAddCategory}
            onSaveTemplate={handleSaveTemplate}
            onDeleteTemplate={handleDeleteTemplate}
            onStartSessionWithTemplate={handleStartSession}
          />
        )}

        {currentTab === 'sessions' && (
          <SessionsView
            session={session}
            queue={queue}
            onUpdateQueueItem={handleUpdateQueueItem}
            onUpdateSession={handleUpdateSession}
            onResetSession={handleResetSession}
            onRestartSession={handleRestartSession}
            onNavigateTab={setCurrentTab}
          />
        )}

        {currentTab === 'reports' && <ReportsView queue={queue} />}

        {currentTab === 'settings' && (
          <SettingsView onClearAllLocalData={handleClearAllLocalData} />
        )}
      </main>

      {isImportOpen && (
        <ImportModal
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          onImportComplete={handleImportComplete}
          existingCategories={categories}
          onAddCategory={handleAddCategory}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SettingsProvider>
        <AppContent />
      </SettingsProvider>
    </ErrorBoundary>
  );
}
