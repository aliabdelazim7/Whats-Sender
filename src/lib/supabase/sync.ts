import { supabase } from './client';
import { CampaignSession, Contact, MessageTemplate, QueueItem } from '../../types';
import { detectCountryFromPhone } from '../phone';

function mapRowToContact(row: any): Contact {
  return {
    id: String(row.id),
    name: row.name || '',
    originalPhone: row.original_phone || '',
    normalizedPhone: row.normalized_phone || '',
    internationalPhone: row.international_phone || '',
    countryCode:
      row.country_code || detectCountryFromPhone(row.normalized_phone || row.original_phone),
    isValidPhone: Boolean(row.is_valid_phone),
    phoneStatus: row.phone_status || 'valid',
    phoneError: row.phone_error || undefined,
    company: row.company || '',
    email: row.email || '',
    category: row.category || 'عام',
    customFields: row.custom_fields && typeof row.custom_fields === 'object' ? row.custom_fields : {},
    isDuplicate: Boolean(row.is_duplicate),
    duplicateOfId: row.duplicate_of_id || undefined,
    excludedFromSession: Boolean(row.excluded_from_session),
    messagingStatus:
      row.messaging_status === 'sent'
        ? 'sent'
        : row.messaging_status === 'skipped'
          ? 'skipped'
          : 'unsent',
    sentAt: row.sent_at ? Number(row.sent_at) : undefined,
    createdAt: Number(row.created_at) || Date.now(),
  };
}

function mapContactToRow(userId: string, c: Contact) {
  return {
    id: c.id,
    user_id: userId,
    name: c.name || '',
    original_phone: c.originalPhone || '',
    normalized_phone: c.normalizedPhone || '',
    international_phone: c.internationalPhone || '',
    country_code: c.countryCode || detectCountryFromPhone(c.normalizedPhone || c.originalPhone),
    is_valid_phone: Boolean(c.isValidPhone),
    phone_status: c.phoneStatus || 'valid',
    phone_error: c.phoneError || null,
    company: c.company || '',
    email: c.email || '',
    category: c.category || 'عام',
    custom_fields: c.customFields || {},
    is_duplicate: Boolean(c.isDuplicate),
    duplicate_of_id: c.duplicateOfId || null,
    excluded_from_session: Boolean(c.excludedFromSession),
    messaging_status: c.messagingStatus || 'unsent',
    sent_at: c.sentAt ?? null,
    created_at: c.createdAt || Date.now(),
  };
}

function mapRowToTemplate(row: any): MessageTemplate {
  return {
    id: String(row.id),
    title: row.title || '',
    content: row.content || '',
    category: row.category || 'عام',
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

function mapRowToSession(row: any): CampaignSession {
  return {
    id: String(row.id),
    name: row.name || 'Campaign',
    templateId: row.template_id || undefined,
    templateContent: row.template_content || '',
    totalCount: Number(row.total_count) || 0,
    currentIndex: Number(row.current_index) || 0,
    status: row.status || 'running',
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

function mapRowToQueueItem(row: any): QueueItem {
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    contactId: String(row.contact_id),
    contactName: row.contact_name || '',
    contactPhone: row.contact_phone || '',
    renderedMessage: row.rendered_message || '',
    status: row.status || 'pending',
    lastAttemptAt: row.last_attempt_at ? Number(row.last_attempt_at) : undefined,
    errorMessage: row.error_message || undefined,
    skipReason: row.skip_reason || undefined,
    attemptCount: Number(row.attempt_count) || 0,
  };
}

export interface CloudSnapshot {
  contacts: Contact[];
  templates: MessageTemplate[];
  categories: string[];
  session: CampaignSession | null;
  queue: QueueItem[];
}

async function fetchAllPaginated<T>(
  buildQuery: (
    from: number,
    to: number,
    withCount?: boolean
  ) => PromiseLike<{ data: T[] | null; count?: number | null; error: any }>
): Promise<T[]> {
  const pageSize = 1000;
  const firstRes = await buildQuery(0, pageSize - 1, true);
  if (firstRes.error) throw firstRes.error;

  const firstRows = firstRes.data || [];
  if (firstRows.length < pageSize) {
    return firstRows;
  }

  const totalCount = firstRes.count ?? 0;
  if (totalCount > pageSize) {
    const offsets: number[] = [];
    for (let offset = pageSize; offset < totalCount; offset += pageSize) {
      offsets.push(offset);
    }

    const allRows: T[] = [...firstRows];
    // Fetch remaining pages in parallel batches of 6
    const concurrency = 6;
    for (let i = 0; i < offsets.length; i += concurrency) {
      const batch = offsets.slice(i, i + concurrency);
      const results = await Promise.all(
        batch.map((offset) => buildQuery(offset, offset + pageSize - 1, false))
      );
      for (const res of results) {
        if (res.error) throw res.error;
        if (res.data) allRows.push(...res.data);
      }
    }
    return allRows;
  }

  // Fallback sequential pagination if count is unavailable
  const all: T[] = [...firstRows];
  let offset = pageSize;
  while (true) {
    const { data, error } = await buildQuery(offset, offset + pageSize - 1, false);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

export async function fetchAllCloudData(userId: string): Promise<CloudSnapshot> {
  const [contactRows, templatesRes, categoriesRes, sessionsRes] = await Promise.all([
    fetchAllPaginated<any>((from, to, withCount) =>
      supabase
        .from('contacts')
        .select('*', withCount ? { count: 'exact' } : undefined)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
    ),
    supabase.from('templates').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
    supabase.from('categories').select('name').eq('user_id', userId).order('created_at', { ascending: true }),
    supabase
      .from('campaign_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(1),
  ]);

  if (templatesRes.error) throw templatesRes.error;
  if (categoriesRes.error) throw categoriesRes.error;
  if (sessionsRes.error) throw sessionsRes.error;

  const latestSessionRow = sessionsRes.data?.[0];
  const session = latestSessionRow ? mapRowToSession(latestSessionRow) : null;

  let queue: QueueItem[] = [];
  if (session) {
    const queueRows = await fetchAllPaginated<any>((from, to, withCount) =>
      supabase
        .from('queue_items')
        .select('*', withCount ? { count: 'exact' } : undefined)
        .eq('user_id', userId)
        .eq('session_id', session.id)
        .order('id', { ascending: true })
        .range(from, to)
    );
    queue = queueRows.map(mapRowToQueueItem);
  }

  return {
    contacts: contactRows.map(mapRowToContact),
    templates: (templatesRes.data || []).map(mapRowToTemplate),
    categories: (categoriesRes.data || []).map((c: any) => String(c.name)).filter(Boolean),
    session,
    queue,
  };
}

export async function upsertContactsToCloud(userId: string, contacts: Contact[]): Promise<void> {
  if (contacts.length === 0) return;
  const rows = contacts.map((c) => mapContactToRow(userId, c));
  const chunkSize = 500;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from('contacts').upsert(chunk, { onConflict: 'id' });
    if (error) throw error;
  }
}

export async function deleteContactFromCloud(userId: string, contactId: string): Promise<void> {
  const { error } = await supabase
    .from('contacts')
    .delete()
    .eq('user_id', userId)
    .eq('id', contactId);
  if (error) throw error;
}

export async function deleteContactsFromCloud(userId: string, contactIds: string[]): Promise<void> {
  if (contactIds.length === 0) return;
  const { error } = await supabase
    .from('contacts')
    .delete()
    .eq('user_id', userId)
    .in('id', contactIds);
  if (error) throw error;
}

export async function clearAllContactsFromCloud(userId: string): Promise<void> {
  const { error } = await supabase.from('contacts').delete().eq('user_id', userId);
  if (error) throw error;
}

export async function upsertCategoryToCloud(userId: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;
  const { error } = await supabase
    .from('categories')
    .upsert({ user_id: userId, name: trimmed }, { onConflict: 'user_id,name' });
  if (error) throw error;
}

export async function upsertTemplateToCloud(userId: string, template: MessageTemplate): Promise<void> {
  const { error } = await supabase.from('templates').upsert(
    {
      id: template.id,
      user_id: userId,
      title: template.title,
      content: template.content,
      category: template.category || 'عام',
      created_at: template.createdAt,
      updated_at: template.updatedAt,
    },
    { onConflict: 'id' }
  );
  if (error) throw error;
}

export async function deleteTemplateFromCloud(userId: string, templateId: string): Promise<void> {
  const { error } = await supabase
    .from('templates')
    .delete()
    .eq('user_id', userId)
    .eq('id', templateId);
  if (error) throw error;
}

export async function upsertSessionMetaInCloud(
  userId: string,
  session: CampaignSession
): Promise<void> {
  const { error: sessionErr } = await supabase.from('campaign_sessions').upsert(
    {
      id: session.id,
      user_id: userId,
      name: session.name,
      template_id: session.templateId || null,
      template_content: session.templateContent,
      total_count: session.totalCount,
      current_index: session.currentIndex,
      status: session.status,
      created_at: session.createdAt,
      updated_at: session.updatedAt,
    },
    { onConflict: 'id' }
  );
  if (sessionErr) throw sessionErr;
}

export async function upsertQueueItemInCloud(
  userId: string,
  q: QueueItem
): Promise<void> {
  const { error } = await supabase.from('queue_items').upsert(
    {
      id: q.id,
      user_id: userId,
      session_id: q.sessionId,
      contact_id: q.contactId,
      contact_name: q.contactName,
      contact_phone: q.contactPhone,
      rendered_message: q.renderedMessage,
      status: q.status,
      last_attempt_at: q.lastAttemptAt ?? null,
      error_message: q.errorMessage || null,
      skip_reason: q.skipReason || null,
      attempt_count: q.attemptCount || 0,
    },
    { onConflict: 'id' }
  );
  if (error) throw error;
}

export async function upsertSessionToCloud(
  userId: string,
  session: CampaignSession,
  queue: QueueItem[]
): Promise<void> {
  await upsertSessionMetaInCloud(userId, session);

  if (queue.length > 0) {
    const qRows = queue.map((q) => ({
      id: q.id,
      user_id: userId,
      session_id: session.id,
      contact_id: q.contactId,
      contact_name: q.contactName,
      contact_phone: q.contactPhone,
      rendered_message: q.renderedMessage,
      status: q.status,
      last_attempt_at: q.lastAttemptAt ?? null,
      error_message: q.errorMessage || null,
      skip_reason: q.skipReason || null,
      attempt_count: q.attemptCount || 0,
    }));
    const chunkSize = 500;
    for (let i = 0; i < qRows.length; i += chunkSize) {
      const { error: qErr } = await supabase
        .from('queue_items')
        .upsert(qRows.slice(i, i + chunkSize), { onConflict: 'id' });
      if (qErr) throw qErr;
    }
  }
}

export async function deleteSessionFromCloud(userId: string, sessionId: string): Promise<void> {
  const { error } = await supabase
    .from('campaign_sessions')
    .delete()
    .eq('user_id', userId)
    .eq('id', sessionId);
  if (error) throw error;
}

export async function clearAllUserCloudData(userId: string): Promise<void> {
  await Promise.all([
    supabase.from('queue_items').delete().eq('user_id', userId),
    supabase.from('campaign_sessions').delete().eq('user_id', userId),
    supabase.from('templates').delete().eq('user_id', userId),
    supabase.from('contacts').delete().eq('user_id', userId),
    supabase.from('categories').delete().eq('user_id', userId),
  ]);
}

export function subscribeToCloudChanges(userId: string, onRemoteChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const trigger = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      onRemoteChange();
    }, 350);
  };

  const channel = supabase
    .channel(`whatsender_${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'contacts', filter: `user_id=eq.${userId}` },
      trigger
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'templates', filter: `user_id=eq.${userId}` },
      trigger
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'categories', filter: `user_id=eq.${userId}` },
      trigger
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'campaign_sessions', filter: `user_id=eq.${userId}` },
      trigger
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'queue_items', filter: `user_id=eq.${userId}` },
      trigger
    )
    .subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    supabase.removeChannel(channel);
  };
}
