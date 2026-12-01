import { useState, useEffect, useRef, useCallback } from 'react';
import { SettingsProvider } from './context/SettingsContext';
import { Navbar } from './components/Navbar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardView } from './features/dashboard/DashboardView';
import { ContactsView } from './features/contacts/ContactsView';
import { ImportModal } from './features/imports/ImportModal';
import { MessageComposer } from './features/templates/MessageComposer';
import { SessionsView } from './features/campaigns/SessionsView';
import { ReportsView } from './features/reports/ReportsView';
import { SettingsView } from './features/settings/SettingsView';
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
  getSavedCategories,
  saveCategories,
} from './lib/storage';
import { renderTemplate } from './lib/template';
import { WORKSPACE_USER_ID } from './lib/supabase/client';
import {
  fetchAllCloudData,
  upsertContactsToCloud,
  deleteContactFromCloud,
  deleteContactsFromCloud,
  clearAllContactsFromCloud,
  upsertCategoryToCloud,
  upsertTemplateToCloud,
  deleteTemplateFromCloud,
  upsertSessionToCloud,
  upsertSessionMetaInCloud,
  upsertQueueItemInCloud,
  deleteSessionFromCloud,
  clearAllUserCloudData,
  subscribeToCloudChanges,
} from './lib/supabase/sync';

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
  const lastLocalMutationAtRef = useRef(0);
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

  const refreshCloudData = useCallback(async (allowInitialMigrate = false) => {
    if (isSyncingRef.current || isClearingRef.current) return;
    // Skip cloud overwrite if a local mutation just happened within the last 3.5 seconds
    if (!allowInitialMigrate && Date.now() - lastLocalMutationAtRef.current < 3500) return;

    isSyncingRef.current = true;
    const fetchStartedAt = Date.now();
    try {
      const snapshot = await fetchAllCloudData(WORKSPACE_USER_ID);
      if (isClearingRef.current) return;
      // If a local mutation occurred while the fetch was in flight, abort overwriting local state
      if (!allowInitialMigrate && lastLocalMutationAtRef.current >= fetchStartedAt - 1000) {
        return;
      }

      // First-time cloud migration: if cloud has 0 contacts & 0 templates, push existing local data up
      if (
        allowInitialMigrate &&
        snapshot.contacts.length === 0 &&
        snapshot.templates.length === 0 &&
        (contactsRef.current.length > 0 || templatesRef.current.length > 0)
      ) {
        if (contactsRef.current.length > 0) {
          await upsertContactsToCloud(WORKSPACE_USER_ID, contactsRef.current);
        }
        for (const tpl of templatesRef.current) {
          await upsertTemplateToCloud(WORKSPACE_USER_ID, tpl);
        }
        for (const cat of categoriesRef.current) {
          await upsertCategoryToCloud(WORKSPACE_USER_ID, cat);
        }
        return;
      }

      // Apply authoritative cloud contacts
      contactsRef.current = snapshot.contacts;
      setContacts(snapshot.contacts);
      await clearAllContacts().catch(() => {});
      if (snapshot.contacts.length > 0) {
        await saveContacts(snapshot.contacts).catch(() => {});
      }

      // Apply authoritative cloud categories
      const mergedCategories = Array.from(
        new Set(['عام', ...getSavedCategories(), ...snapshot.categories])
      );
      categoriesRef.current = mergedCategories;
      setCategories(mergedCategories);
      saveCategories(mergedCategories);

      // Apply authoritative cloud templates
      templatesRef.current = snapshot.templates;
      setTemplates(snapshot.templates);
      for (const t of snapshot.templates) {
        await saveTemplate(t).catch(() => {});
      }

      // Apply authoritative cloud session & queue (only if newer than local session)
      if (snapshot.session) {
        const localUpdatedAt = sessionRef.current?.updatedAt || 0;
        const isSameSession = sessionRef.current?.id === snapshot.session.id;
        if (!sessionRef.current || !isSameSession || snapshot.session.updatedAt > localUpdatedAt) {
          sessionRef.current = snapshot.session;
          queueRef.current = snapshot.queue;
          setSession(snapshot.session);
          setQueue(snapshot.queue);
          await saveSession(snapshot.session).catch(() => {});
          if (snapshot.queue.length > 0) {
            await saveQueueItems(snapshot.queue).catch(() => {});
          }
        }
      } else if (sessionRef.current && sessionRef.current.status !== 'completed') {
        const oldId = sessionRef.current.id;
        sessionRef.current = null;
        queueRef.current = [];
        setSession(null);
        setQueue([]);
        await deleteSession(oldId).catch(() => {});
      }
    } catch (err) {
      console.warn('Supabase sync error:', err);
    } finally {
      isSyncingRef.current = false;
    }
  }, []);

  // Load Local Cache & Sync with Supabase immediately
  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const [storedContacts, storedTemplates, latestSession] = await Promise.all([
          getAllContacts(),
          getAllTemplates(),
          getLatestSession(),
        ]);

        if (!active) return;

        contactsRef.current = storedContacts;
        templatesRef.current = storedTemplates;
        setContacts(storedContacts);
        setTemplates(storedTemplates);

        if (latestSession) {
          sessionRef.current = latestSession;
          setSession(latestSession);
          const queueItems = await getQueueItems(latestSession.id);
          if (active) {
            queueRef.current = queueItems;
            setQueue(queueItems);
          }
        }

        refreshCloudData(true).catch(() => {});
      } catch (err) {
        console.error('Failed to initialize app:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    }

    init();

    return () => {
      active = false;
    };
  }, [refreshCloudData]);

  // Realtime subscription + focus refresh
  useEffect(() => {
    const unsubscribe = subscribeToCloudChanges(WORKSPACE_USER_ID, () => {
      refreshCloudData(false);
    });

    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshCloudData(false);
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);

    return () => {
      unsubscribe();
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [refreshCloudData]);

  // Contact Handlers
  const handleImportComplete = async (newContacts: Contact[]) => {
    const currentContacts = contactsRef.current;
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

    const updated = [...uniqueNewContacts, ...currentContacts];
    contactsRef.current = updated;
    setContacts(updated);
    await saveContacts(uniqueNewContacts);

    upsertContactsToCloud(WORKSPACE_USER_ID, uniqueNewContacts).catch((err) =>
      console.warn('Cloud import sync failed:', err)
    );
  };

  const handleSyncFromCloud = async () => {
    await refreshCloudData(false);
  };

  const handleSyncToCloud = async () => {
    await upsertContactsToCloud(WORKSPACE_USER_ID, contactsRef.current);
  };

  const handleDeleteContact = async (id: string) => {
    const updated = contactsRef.current.filter((c) => c.id !== id);
    contactsRef.current = updated;
    setContacts(updated);
    await deleteContact(id);

    deleteContactFromCloud(WORKSPACE_USER_ID, id).catch((err) =>
      console.warn('Failed to delete contact from Supabase:', err)
    );
  };

  const handleClearAllContacts = async () => {
    isClearingRef.current = true;
    try {
      contactsRef.current = [];
      setContacts([]);
      await clearAllContacts();
      await clearAllContactsFromCloud(WORKSPACE_USER_ID);
    } finally {
      isClearingRef.current = false;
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
      upsertContactsToCloud(WORKSPACE_USER_ID, [target]).catch(() => {});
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
      upsertContactsToCloud(WORKSPACE_USER_ID, [target]).catch(() => {});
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
      upsertCategoryToCloud(WORKSPACE_USER_ID, trimmed).catch(() => {});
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
      upsertContactsToCloud(WORKSPACE_USER_ID, updatedContacts).catch(() => {});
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
    deleteContactsFromCloud(WORKSPACE_USER_ID, ids).catch((err) =>
      console.warn('Failed to bulk delete contacts from Supabase:', err)
    );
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

    upsertTemplateToCloud(WORKSPACE_USER_ID, template).catch((err) =>
      console.warn('Failed to sync template to Supabase:', err)
    );
  };

  const handleDeleteTemplate = async (id: string) => {
    const updated = templatesRef.current.filter((t) => t.id !== id);
    templatesRef.current = updated;
    setTemplates(updated);
    await deleteTemplate(id);

    deleteTemplateFromCloud(WORKSPACE_USER_ID, id).catch((err) =>
      console.warn('Failed to delete template from Supabase:', err)
    );
  };

  // Session Handlers
  const handleStartSession = async (
    templateContent: string,
    targetContacts?: Contact[]
  ) => {
    const validRecipients =
      targetContacts && targetContacts.length > 0
        ? targetContacts.filter((c) => c.isValidPhone && !c.excludedFromSession)
        : contactsRef.current.filter(
            (c) => c.isValidPhone && !c.excludedFromSession && c.messagingStatus !== 'sent'
          );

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
      const rendered = renderTemplate(templateContent, c);
      return {
        id: `q_${sessionId}_${idx}`,
        sessionId,
        contactId: c.id,
        contactName: c.name || c.originalPhone,
        contactPhone: c.normalizedPhone,
        renderedMessage: rendered.renderedText,
        status: 'pending',
        attemptCount: 0,
      };
    });

    sessionRef.current = newSession;
    queueRef.current = newQueue;
    setSession(newSession);
    setQueue(newQueue);

    lastLocalMutationAtRef.current = Date.now();
    await saveSession(newSession);
    await saveQueueItems(newQueue);
    setCurrentTab('sessions');

    upsertSessionToCloud(WORKSPACE_USER_ID, newSession, newQueue).catch(() => {});
  };

  const handleUpdateQueueItem = async (updatedItem: QueueItem) => {
    lastLocalMutationAtRef.current = Date.now();
    const updatedQueue = queueRef.current.map((item) =>
      item.id === updatedItem.id ? updatedItem : item
    );
    queueRef.current = updatedQueue;
    setQueue(updatedQueue);
    await updateQueueItem(updatedItem);

    const currentSession = sessionRef.current
      ? { ...sessionRef.current, updatedAt: Date.now() }
      : null;
    if (currentSession) {
      sessionRef.current = currentSession;
      setSession(currentSession);
      await saveSession(currentSession);
    }

    if (
      updatedItem.status === 'confirmed_sent' ||
      updatedItem.status === 'skipped'
    ) {
      const newStatus = updatedItem.status === 'confirmed_sent' ? 'sent' : 'skipped';
      const updatedContacts = contactsRef.current.map((c) =>
        c.id === updatedItem.contactId
          ? {
              ...c,
              messagingStatus: newStatus as 'sent' | 'skipped',
              sentAt: updatedItem.status === 'confirmed_sent' ? Date.now() : c.sentAt,
            }
          : c
      );
      contactsRef.current = updatedContacts;
      setContacts(updatedContacts);
      const targetContact = updatedContacts.find((c) => c.id === updatedItem.contactId);
      if (targetContact) {
        await saveContacts([targetContact]);
        upsertContactsToCloud(WORKSPACE_USER_ID, [targetContact]).catch(() => {});
      }
    }

    upsertQueueItemInCloud(WORKSPACE_USER_ID, updatedItem).catch(() => {});
    if (currentSession) {
      upsertSessionMetaInCloud(WORKSPACE_USER_ID, currentSession).catch(() => {});
    }
  };

  const handleUpdateSession = async (updatedSession: CampaignSession) => {
    lastLocalMutationAtRef.current = Date.now();
    const nextSession = { ...updatedSession, updatedAt: Date.now() };
    sessionRef.current = nextSession;
    setSession(nextSession);
    await saveSession(nextSession);

    upsertSessionMetaInCloud(WORKSPACE_USER_ID, nextSession).catch(() => {});
  };

  const handleResetSession = async () => {
    lastLocalMutationAtRef.current = Date.now();
    const oldSessionId = sessionRef.current?.id;
    sessionRef.current = null;
    queueRef.current = [];
    setSession(null);
    setQueue([]);
    await clearAllSessions();

    if (oldSessionId) {
      deleteSessionFromCloud(WORKSPACE_USER_ID, oldSessionId).catch(() => {});
    }
  };

  const handleRestartSession = async () => {
    if (!sessionRef.current || queueRef.current.length === 0) return;
    lastLocalMutationAtRef.current = Date.now();

    const resetSession: CampaignSession = {
      ...sessionRef.current,
      currentIndex: 0,
      status: 'running',
      updatedAt: Date.now(),
    };

    const resetQueue: QueueItem[] = queueRef.current.map((q) => ({
      ...q,
      status: 'pending',
      attemptCount: 0,
      lastAttemptAt: undefined,
      skipReason: undefined,
    }));

    sessionRef.current = resetSession;
    queueRef.current = resetQueue;
    setSession(resetSession);
    setQueue(resetQueue);

    await saveSession(resetSession);
    await saveQueueItems(resetQueue);

    upsertSessionToCloud(WORKSPACE_USER_ID, resetSession, resetQueue).catch(() => {});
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

    clearAllUserCloudData(WORKSPACE_USER_ID).catch((err) =>
      console.warn('Failed to clear cloud data in Supabase:', err)
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900 text-slate-500">
        <p className="text-sm font-medium animate-pulse">
          جاري تحميل البيانات... / Loading data...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors">
      <Navbar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        cloudConnected={true}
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
            onSyncFromSheets={handleSyncFromCloud}
            onSyncToCloud={handleSyncToCloud}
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
          <SettingsView
            onClearAllLocalData={handleClearAllLocalData}
            onSyncNow={handleSyncFromCloud}
          />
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
