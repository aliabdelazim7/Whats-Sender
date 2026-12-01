import React, { useState, useMemo } from 'react';
import {
  Search,
  Trash2,
  CheckCircle2,
  XCircle,
  Copy,
  UserCheck,
  CloudUpload,
  RefreshCw,
  Tag,
  Globe,
  Building2,
  Plus,
  Send,
  FilterX,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { Contact } from '../../types';
import { getCountryInfo } from '../../lib/phone';

interface ContactsViewProps {
  contacts: Contact[];
  onDeleteContact: (id: string) => void;
  onClearAll: () => Promise<void> | void;
  onOpenImport: () => void;
  onToggleExclude: (id: string) => void;
  onSyncFromSheets?: () => Promise<void>;
  onSyncToCloud?: () => Promise<void>;
  onUpdateContactCategory?: (contactId: string, newCategory: string) => void;
  onBulkUpdateCategory?: (contactIds: string[], newCategory: string) => Promise<void> | void;
  onBulkDeleteContacts?: (contactIds: string[]) => Promise<void> | void;
  onAddCategory?: (category: string) => void;
  onSendToSegment?: (preset: {
    category?: string;
    country?: string;
    status?: 'unsent' | 'all' | 'sent' | 'skipped';
    targetIds?: string[];
  }) => void;
  existingCategories?: string[];
}

export const ContactsView: React.FC<ContactsViewProps> = ({
  contacts,
  onDeleteContact,
  onClearAll,
  onOpenImport,
  onToggleExclude,
  onSyncFromSheets,
  onSyncToCloud,
  onUpdateContactCategory,
  onBulkUpdateCategory,
  onBulkDeleteContacts,
  onAddCategory,
  onSendToSegment,
  existingCategories = ['عام', 'عيادات', 'ملابس وأحذية', 'مطاعم', 'عقارات', 'خدمات'],
}) => {
  const { settings, t } = useSettings();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<
    'all' | 'valid' | 'invalid' | 'duplicates' | 'unsent' | 'sent' | 'skipped' | 'excluded' | 'active'
  >('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [minScoreFilter, setMinScoreFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState<string>('');
  const [showNewCatInput, setShowNewCatInput] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 50;

  // Extract all categories dynamically from contacts + existing
  const allCategories = useMemo(() => {
    const set = new Set<string>(existingCategories);
    contacts.forEach((c) => {
      if (c.category && c.category.trim()) set.add(c.category.trim());
    });
    return Array.from(set);
  }, [contacts, existingCategories]);

  // Extract countries dynamically
  const allCountries = useMemo(() => {
    const countryMap = new Map<string, number>();
    contacts.forEach((c) => {
      if (c.countryCode) {
        const code = c.countryCode.toUpperCase();
        countryMap.set(code, (countryMap.get(code) || 0) + 1);
      }
    });
    return Array.from(countryMap.entries()).map(([code, count]) => ({
      code,
      count,
      ...getCountryInfo(code),
    }));
  }, [contacts]);

  // Extract companies dynamically
  const allCompanies = useMemo(() => {
    const companyMap = new Map<string, number>();
    contacts.forEach((c) => {
      const comp = c.company?.trim();
      if (comp) {
        companyMap.set(comp, (companyMap.get(comp) || 0) + 1);
      }
    });
    return Array.from(companyMap.entries()).map(([name, count]) => ({ name, count }));
  }, [contacts]);

  // Extract cities dynamically from customFields.city
  const allCities = useMemo(() => {
    const map = new Map<string, number>();
    contacts.forEach((c) => {
      const city = c.customFields?.city?.trim();
      if (city) map.set(city, (map.get(city) || 0) + 1);
    });
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [contacts]);

  // Extract lead tiers dynamically from customFields.tier
  const allTiers = useMemo(() => {
    const map = new Map<string, number>();
    contacts.forEach((c) => {
      const tier = c.customFields?.tier?.trim().toUpperCase();
      if (tier) map.set(tier, (map.get(tier) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, count]) => ({ name, count }));
  }, [contacts]);

  const hasScores = useMemo(
    () => contacts.some((c) => c.customFields?.score && !isNaN(Number(c.customFields.score))),
    [contacts]
  );

  const filteredContacts = useMemo(() => {
    return contacts.filter((c) => {
      // Filter tab
      if (filterType === 'valid' && !c.isValidPhone) return false;
      if (filterType === 'invalid' && c.isValidPhone) return false;
      if (filterType === 'duplicates' && !c.isDuplicate) return false;
      if (filterType === 'unsent' && (c.messagingStatus === 'sent' || c.messagingStatus === 'skipped')) return false;
      if (filterType === 'sent' && c.messagingStatus !== 'sent') return false;
      if (filterType === 'skipped' && c.messagingStatus !== 'skipped') return false;
      if (filterType === 'excluded' && !c.excludedFromSession) return false;
      if (filterType === 'active' && (!c.isValidPhone || c.excludedFromSession)) return false;

      // Category filter
      if (categoryFilter !== 'all' && (c.category || 'عام') !== categoryFilter) return false;

      // Country filter
      if (countryFilter !== 'all' && (c.countryCode || '').toUpperCase() !== countryFilter.toUpperCase()) return false;

      // Company filter
      if (companyFilter !== 'all' && (c.company?.trim() || '') !== companyFilter) return false;

      // City filter
      if (cityFilter !== 'all' && (c.customFields?.city?.trim() || '') !== cityFilter) return false;

      // Lead Tier filter
      if (tierFilter !== 'all' && (c.customFields?.tier?.trim().toUpperCase() || '') !== tierFilter.toUpperCase()) return false;

      // Lead Quality Score filter
      if (minScoreFilter !== 'all') {
        const score = Number(c.customFields?.score);
        if (isNaN(score)) return false;
        if (minScoreFilter === 'lt70') {
          if (score >= 70) return false;
        } else {
          const minVal = Number(minScoreFilter);
          if (!isNaN(minVal) && score < minVal) return false;
        }
      }

      // Search query
      if (!searchTerm) return true;
      const q = searchTerm.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.originalPhone.toLowerCase().includes(q) ||
        c.normalizedPhone.toLowerCase().includes(q) ||
        (c.company && c.company.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.category && c.category.toLowerCase().includes(q)) ||
        Object.values(c.customFields || {}).some((v) => String(v).toLowerCase().includes(q))
      );
    });
  }, [
    contacts,
    filterType,
    categoryFilter,
    countryFilter,
    companyFilter,
    cityFilter,
    tierFilter,
    minScoreFilter,
    searchTerm,
  ]);

  const totalPages = Math.ceil(filteredContacts.length / pageSize) || 1;
  const currentPage = Math.min(page, totalPages);
  const paginatedContacts = filteredContacts.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  const isAr = settings.language === 'ar';

  const handleSyncToCloud = async () => {
    if (!onSyncToCloud) return;
    if (contacts.length === 0) {
      alert(isAr ? 'لا توجد جهات اتصال لمزامنتها.' : 'No contacts to sync.');
      return;
    }

    setIsSyncing(true);
    setSyncStatus(null);
    try {
      await onSyncToCloud();
      setSyncStatus(
        isAr
          ? `تمت مزامنة وحفظ ${contacts.length} جهة اتصال في السحابة (Supabase) بنجاح!`
          : `Successfully synced and saved ${contacts.length} contacts to Supabase!`
      );
      setTimeout(() => setSyncStatus(null), 5000);
    } catch (e: any) {
      alert(e.message || (isAr ? 'فشلت المزامنة مع السحابة' : 'Failed to sync with cloud'));
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.contacts.title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAr
              ? `${contacts.length} سجل جهة اتصال محفوظ`
              : `${contacts.length} total contact records`}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
          {onSyncFromSheets && (
            <button
              disabled={isSyncing}
              onClick={async () => {
                setIsSyncing(true);
                setSyncStatus(null);
                try {
                  await onSyncFromSheets();
                  setSyncStatus(
                    isAr
                      ? 'تم تحديث وجلب الأرقام من السحابة بنجاح!'
                      : 'Contacts synced from cloud successfully!'
                  );
                  setTimeout(() => setSyncStatus(null), 5000);
                } catch (e: any) {
                  alert(e.message || (isAr ? 'فشل جلب البيانات من السحابة' : 'Failed to fetch data from cloud'));
                } finally {
                  setIsSyncing(false);
                }
              }}
              title={isAr ? 'تحديث وجلب الأرقام من Supabase' : 'Fetch and update contacts from Supabase'}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/80 rounded-xl transition cursor-pointer border border-blue-200 dark:border-blue-800 disabled:opacity-50 min-h-[44px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث من السحابة' : 'Sync from Cloud'}</span>
            </button>
          )}

          {onSyncToCloud && contacts.length > 0 && (
            <button
              disabled={isSyncing}
              onClick={handleSyncToCloud}
              title={isAr ? 'حفظ ومزامنة جميع الأرقام في Supabase' : 'Save and sync all contacts to Supabase'}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/80 rounded-xl transition cursor-pointer border border-emerald-200 dark:border-emerald-800 disabled:opacity-50 min-h-[44px]"
            >
              <CloudUpload className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {isSyncing
                  ? (isAr ? 'جاري الحفظ...' : 'Saving...')
                  : (isAr ? 'حفظ في السحابة' : 'Save to Cloud')}
              </span>
            </button>
          )}

          {contacts.length > 0 && (
            <button
              disabled={isSyncing}
              onClick={async () => {
                if (!window.confirm(t.contacts.confirmClear)) return;
                setIsSyncing(true);
                setSyncStatus(null);
                try {
                  await onClearAll();
                  setSelectedIds([]);
                  setSyncStatus(
                    isAr
                      ? 'تم مسح جميع جهات الاتصال محلياً ومن Google Sheets بنجاح!'
                      : 'All contacts cleared locally and from Google Sheets!'
                  );
                  setTimeout(() => setSyncStatus(null), 5000);
                } catch (e: any) {
                  alert(e?.message || (isAr ? 'حدث خطأ أثناء مسح البيانات من Google Sheets' : 'Failed to clear Google Sheets'));
                } finally {
                  setIsSyncing(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/50 rounded-xl transition cursor-pointer disabled:opacity-50 min-h-[44px]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.contacts.clearAll}</span>
            </button>
          )}

          <button
            onClick={onOpenImport}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer min-h-[44px]"
          >
            <span>+ {t.dashboard.importNew}</span>
          </button>
        </div>
      </div>

      {syncStatus && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{syncStatus}</span>
        </div>
      )}

      {/* Search & Filters Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col gap-3 shadow-xs">
        <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
          {/* Search Input */}
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute top-3 left-3 rtl:left-auto rtl:right-3 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder={t.contacts.searchPlaceholder}
              className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg pl-9 pr-3 rtl:pl-3 rtl:pr-9 py-2 text-xs focus:ring-1 focus:ring-emerald-500 outline-hidden"
            />
          </div>

          {/* Status Filters */}
          <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
            <button
              onClick={() => {
                setFilterType('all');
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                filterType === 'all'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.contacts.filterAll} ({contacts.length})
            </button>

            <button
              onClick={() => {
                setFilterType('valid');
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                filterType === 'valid'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.contacts.filterValid} ({contacts.filter((c) => c.isValidPhone).length})
            </button>

            <button
              onClick={() => {
                setFilterType('invalid');
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                filterType === 'invalid'
                  ? 'bg-red-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.contacts.filterInvalid} ({contacts.filter((c) => !c.isValidPhone).length})
            </button>

            <button
              onClick={() => {
                setFilterType('duplicates');
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                filterType === 'duplicates'
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.contacts.filterDuplicates} ({contacts.filter((c) => c.isDuplicate).length})
            </button>

            <button
              onClick={() => {
                setFilterType('unsent');
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                filterType === 'unsent'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {isAr ? 'لم يُرسل' : 'Unsent'} ({contacts.filter((c) => c.messagingStatus !== 'sent' && c.messagingStatus !== 'skipped').length})
            </button>

            <button
              onClick={() => {
                setFilterType('sent');
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                filterType === 'sent'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {isAr ? 'تم الإرسال' : 'Sent'} ({contacts.filter((c) => c.messagingStatus === 'sent').length})
            </button>

            <button
              onClick={() => {
                setFilterType('skipped');
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                filterType === 'skipped'
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {isAr ? 'تم التخطي' : 'Skipped'} ({contacts.filter((c) => c.messagingStatus === 'skipped').length})
            </button>

            <button
              onClick={() => {
                setFilterType('excluded');
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                filterType === 'excluded'
                  ? 'bg-purple-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {isAr ? 'مستبعد' : 'Excluded'} ({contacts.filter((c) => c.excludedFromSession).length})
            </button>

            <button
              onClick={() => {
                setFilterType('active');
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                filterType === 'active'
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {isAr ? 'جاهز للإرسال' : 'Ready'} ({contacts.filter((c) => c.isValidPhone && !c.excludedFromSession).length})
            </button>
          </div>
        </div>

        {/* Segment Filters: Category, Country, Company & Quick Add Category */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 w-full text-xs">
          {/* Category Dropdown */}
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
            <Tag className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="text-slate-500 text-[11px] font-medium">{isAr ? 'التصنيف:' : 'Category:'}</span>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-hidden cursor-pointer"
            >
              <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                {isAr ? 'جميع التصنيفات' : 'All Categories'} ({contacts.length})
              </option>
              {allCategories.map((cat) => {
                const count = contacts.filter((c) => (c.category || 'عام') === cat).length;
                return (
                  <option key={cat} value={cat} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    🏷️ {cat} ({count})
                  </option>
                );
              })}
            </select>
          </div>

          {/* Country Dropdown */}
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
            <Globe className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="text-slate-500 text-[11px] font-medium">{isAr ? 'الدولة:' : 'Country:'}</span>
            <select
              value={countryFilter}
              onChange={(e) => {
                setCountryFilter(e.target.value);
                setPage(1);
              }}
              className="bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-hidden cursor-pointer"
            >
              <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                {isAr ? 'جميع الدول' : 'All Countries'} ({contacts.length})
              </option>
              {allCountries.map((c) => (
                <option key={c.code} value={c.code} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  {c.flag} {isAr ? c.nameAr : c.nameEn} ({c.count})
                </option>
              ))}
            </select>
          </div>

          {/* Company Dropdown */}
          {allCompanies.length > 0 && (
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <Building2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span className="text-slate-500 text-[11px] font-medium">{isAr ? 'الجهة:' : 'Company:'}</span>
              <select
                value={companyFilter}
                onChange={(e) => {
                  setCompanyFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-hidden cursor-pointer max-w-[160px]"
              >
                <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  {isAr ? 'جميع الجهات' : 'All Companies'} ({allCompanies.length})
                </option>
                {allCompanies.map((comp) => (
                  <option key={comp.name} value={comp.name} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    {comp.name} ({comp.count})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* City Dropdown */}
          {allCities.length > 0 && (
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <span className="text-xs">🏙️</span>
              <span className="text-slate-500 text-[11px] font-medium">{isAr ? 'المدينة:' : 'City:'}</span>
              <select
                value={cityFilter}
                onChange={(e) => {
                  setCityFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-hidden cursor-pointer max-w-[150px]"
              >
                <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  {isAr ? 'كل المدن' : 'All Cities'} ({allCities.length})
                </option>
                {allCities.map((city) => (
                  <option key={city.name} value={city.name} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    {city.name} ({city.count})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Lead Tier Dropdown */}
          {allTiers.length > 0 && (
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <span className="text-xs">⭐</span>
              <span className="text-slate-500 text-[11px] font-medium">{isAr ? 'الفئة (Tier):' : 'Tier:'}</span>
              <select
                value={tierFilter}
                onChange={(e) => {
                  setTierFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-hidden cursor-pointer"
              >
                <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  {isAr ? 'كل الفئات' : 'All Tiers'}
                </option>
                {allTiers.map((tier) => (
                  <option key={tier.name} value={tier.name} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    Tier {tier.name} ({tier.count})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Min Lead Quality Score Dropdown */}
          {hasScores && (
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <span className="text-xs">📊</span>
              <span className="text-slate-500 text-[11px] font-medium">{isAr ? 'التقييم:' : 'Score:'}</span>
              <select
                value={minScoreFilter}
                onChange={(e) => {
                  setMinScoreFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-hidden cursor-pointer"
              >
                <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  {isAr ? 'كل التقييمات' : 'All Scores'}
                </option>
                <option value="75" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  75+ ({isAr ? 'ممتاز' : 'High'})
                </option>
                <option value="70" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  70+ ({isAr ? 'جيد جداً' : 'Good'})
                </option>
                <option value="65" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  65+
                </option>
                <option value="lt70" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  {isAr ? 'أقل من 70' : '< 70'}
                </option>
              </select>
            </div>
          )}

          {/* Quick Add New Category */}
          {onAddCategory && (
            !showNewCatInput ? (
              <button
                type="button"
                onClick={() => setShowNewCatInput(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 rounded-lg border border-emerald-200 dark:border-emerald-800 cursor-pointer transition"
              >
                <Plus className="w-3 h-3" />
                <span>{isAr ? 'تصنيف جديد' : 'New Category'}</span>
              </button>
            ) : (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newCatName.trim()) {
                      onAddCategory(newCatName.trim());
                      setBulkCategory(newCatName.trim());
                      setNewCatName('');
                      setShowNewCatInput(false);
                    }
                  }}
                  placeholder={isAr ? 'اسم التصنيف...' : 'Category name...'}
                  className="bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-emerald-500 rounded-lg px-2 py-1 text-xs outline-hidden w-32"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newCatName.trim()) {
                      onAddCategory(newCatName.trim());
                      setBulkCategory(newCatName.trim());
                    }
                    setNewCatName('');
                    setShowNewCatInput(false);
                  }}
                  className="px-2 py-1 text-[11px] font-bold bg-emerald-600 text-white rounded-lg cursor-pointer"
                >
                  {isAr ? 'حفظ' : 'Add'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewCatName('');
                    setShowNewCatInput(false);
                  }}
                  className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )
          )}

          {(categoryFilter !== 'all' ||
            countryFilter !== 'all' ||
            companyFilter !== 'all' ||
            cityFilter !== 'all' ||
            tierFilter !== 'all' ||
            minScoreFilter !== 'all' ||
            filterType !== 'all' ||
            searchTerm) && (
            <button
              onClick={() => {
                setCategoryFilter('all');
                setCountryFilter('all');
                setCompanyFilter('all');
                setCityFilter('all');
                setTierFilter('all');
                setMinScoreFilter('all');
                setFilterType('all');
                setSearchTerm('');
                setPage(1);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 rounded-lg cursor-pointer transition"
            >
              <FilterX className="w-3 h-3" />
              <span>{isAr ? 'إعادة ضبط كل الفلاتر' : 'Reset All Filters'}</span>
            </button>
          )}

          <div className="flex items-center gap-2 mr-auto rtl:mr-0 rtl:ml-auto">
            <span className="text-slate-400 text-[11px]">
              {isAr ? (
                <>المطابق: <strong className="text-emerald-600">{filteredContacts.length}</strong> من {contacts.length}</>
              ) : (
                <>Matching: <strong className="text-emerald-600">{filteredContacts.length}</strong> of {contacts.length}</>
              )}
            </span>

            {onSendToSegment && filteredContacts.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onSendToSegment({
                    category: categoryFilter !== 'all' ? categoryFilter : undefined,
                    country: countryFilter !== 'all' ? countryFilter : undefined,
                    status:
                      filterType === 'sent'
                        ? 'sent'
                        : filterType === 'skipped'
                          ? 'skipped'
                          : filterType === 'unsent'
                            ? 'unsent'
                            : 'all',
                    targetIds:
                      selectedIds.length > 0
                        ? selectedIds
                        : cityFilter !== 'all' ||
                            tierFilter !== 'all' ||
                            minScoreFilter !== 'all' ||
                            companyFilter !== 'all' ||
                            searchTerm
                          ? filteredContacts.map((c) => c.id)
                          : undefined,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer transition"
              >
                <Send className="w-3 h-3" />
                <span>
                  {selectedIds.length > 0
                    ? (isAr ? `إرسال للمحددين (${selectedIds.length})` : `Message Selected (${selectedIds.length})`)
                    : (isAr ? `إرسال للمطابقين (${filteredContacts.length})` : `Message Matching (${filteredContacts.length})`)}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Bulk Actions Bar (shown when contacts are selected or filtered) */}
        {(selectedIds.length > 0 || (filteredContacts.length > 0 && onBulkUpdateCategory)) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs bg-slate-50/70 dark:bg-slate-800/40 -mx-4 px-4 -mb-4 pb-3 rounded-b-xl">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={paginatedContacts.length > 0 && paginatedContacts.every((c) => selectedIds.includes(c.id))}
                  onChange={(e) => {
                    if (e.target.checked) {
                      const next = Array.from(new Set([...selectedIds, ...paginatedContacts.map((c) => c.id)]));
                      setSelectedIds(next);
                    } else {
                      const pageSet = new Set(paginatedContacts.map((c) => c.id));
                      setSelectedIds(selectedIds.filter((id) => !pageSet.has(id)));
                    }
                  }}
                  className="w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer"
                />
                <span>{isAr ? 'تحديد الصفحة' : 'Select Page'}</span>
              </label>

              {filteredContacts.length > paginatedContacts.length && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(filteredContacts.map((c) => c.id))}
                  className="text-[11px] font-semibold text-emerald-600 hover:underline cursor-pointer"
                >
                  {isAr ? `تحديد كل المطابقين (${filteredContacts.length})` : `Select All Matching (${filteredContacts.length})`}
                </button>
              )}

              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-[11px] text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  {isAr ? `إلغاء التحديد (${selectedIds.length})` : `Clear Selection (${selectedIds.length})`}
                </button>
              )}
            </div>

            {onBulkUpdateCategory && (
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={bulkCategory || allCategories[0] || 'عام'}
                  onChange={(e) => setBulkCategory(e.target.value)}
                  className="bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-semibold outline-hidden cursor-pointer"
                >
                  {allCategories.map((cat) => (
                    <option key={cat} value={cat} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                      🏷️ {cat}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const targetCat = bulkCategory || allCategories[0] || 'عام';
                    const targetIds = selectedIds.length > 0 ? selectedIds : filteredContacts.map((c) => c.id);
                    onBulkUpdateCategory(targetIds, targetCat);
                    setSelectedIds([]);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer transition"
                >
                  {selectedIds.length > 0
                    ? (isAr ? `نقل المحددين (${selectedIds.length})` : `Move Selected (${selectedIds.length})`)
                    : (isAr ? `نقل كل المطابقين (${filteredContacts.length})` : `Move All Matching (${filteredContacts.length})`)}
                </button>

                {selectedIds.length > 0 && onBulkDeleteContacts && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(isAr ? `حذف ${selectedIds.length} جهة اتصال محددة؟` : `Delete ${selectedIds.length} selected contacts?`)) {
                        onBulkDeleteContacts(selectedIds);
                        setSelectedIds([]);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer transition"
                  >
                    {isAr ? `حذف المحددين (${selectedIds.length})` : `Delete (${selectedIds.length})`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Contacts Table & Mobile Card List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
        {/* Desktop Table View (Hidden on mobile < sm) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-xs text-left rtl:text-right text-slate-600 dark:text-slate-300">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3 w-8">
                  <input
                    type="checkbox"
                    checked={paginatedContacts.length > 0 && paginatedContacts.every((c) => selectedIds.includes(c.id))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds(Array.from(new Set([...selectedIds, ...paginatedContacts.map((c) => c.id)])));
                      } else {
                        const pageSet = new Set(paginatedContacts.map((c) => c.id));
                        setSelectedIds(selectedIds.filter((id) => !pageSet.has(id)));
                      }
                    }}
                    className="w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer"
                  />
                </th>
                <th className="p-3">#</th>
                <th className="p-3">{t.contacts.name}</th>
                <th className="p-3">{isAr ? 'التصنيف' : 'Category'}</th>
                <th className="p-3">{t.contacts.phone}</th>
                <th className="p-3">{t.contacts.original}</th>
                <th className="p-3">{t.contacts.company}</th>
                <th className="p-3">{t.contacts.status}</th>
                <th className="p-3 text-center">{t.contacts.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedContacts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    {t.contacts.noContacts}
                  </td>
                </tr>
              ) : (
                paginatedContacts.map((contact, index) => {
                  const itemNumber = (currentPage - 1) * pageSize + index + 1;
                  const countryInfo = getCountryInfo(contact.countryCode);
                  const isSelected = selectedIds.includes(contact.id);
                  return (
                    <tr
                      key={contact.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition ${
                        contact.excludedFromSession ? 'opacity-50' : ''
                      } ${isSelected ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}`}
                    >
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds((prev) => [...prev, contact.id]);
                            } else {
                              setSelectedIds((prev) => prev.filter((id) => id !== contact.id));
                            }
                          }}
                          className="w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer"
                        />
                      </td>
                      <td className="p-3 text-slate-400">{itemNumber}</td>
                      <td className="p-3 font-medium text-slate-900 dark:text-white">
                        {contact.name || '—'}
                      </td>
                      <td className="p-3">
                        {onUpdateContactCategory ? (
                          <select
                            value={contact.category || 'عام'}
                            onChange={(e) => onUpdateContactCategory(contact.id, e.target.value)}
                            className="text-[11px] font-semibold bg-emerald-50 dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-md px-1.5 py-0.5 outline-hidden cursor-pointer"
                          >
                            {allCategories.map((cat) => (
                              <option key={cat} value={cat} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                                🏷️ {cat}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            🏷️ {contact.category || 'عام'}
                          </span>
                        )}
                      </td>
                      <td className="p-3 font-mono">
                        <div className="flex items-center gap-1.5">
                          {contact.countryCode && (
                            <span title={countryInfo.nameAr} className="text-sm">
                              {countryInfo.flag}
                            </span>
                          )}
                          {contact.isValidPhone ? (
                            <span dir="ltr" className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              {contact.internationalPhone || contact.normalizedPhone}
                            </span>
                          ) : (
                            <span dir="ltr" className="text-red-500 line-through">
                              {contact.originalPhone}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 font-mono text-slate-400" dir="ltr">{contact.originalPhone}</td>
                      <td className="p-3 text-slate-500">{contact.company || '—'}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          {contact.isValidPhone ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-3 h-3" />
                              {isAr ? 'صالح' : 'Valid'}
                            </span>
                          ) : (
                            <span
                              title={contact.phoneError}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400"
                            >
                              <XCircle className="w-3 h-3" />
                              {isAr ? 'غير صالح' : 'Invalid'}
                            </span>
                          )}

                          {contact.messagingStatus === 'sent' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                              {isAr ? 'تم الإرسال' : 'Sent'}
                            </span>
                          ) : contact.messagingStatus === 'skipped' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                              {isAr ? 'تم التخطي' : 'Skipped'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500">
                              {isAr ? 'لم يُرسل' : 'Unsent'}
                            </span>
                          )}

                          {contact.isDuplicate && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400">
                              <Copy className="w-3 h-3" />
                              {isAr ? 'مكرر' : 'Duplicate'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => onToggleExclude(contact.id)}
                            title={
                              contact.excludedFromSession
                                ? (isAr ? 'تضمين في الجلسة' : 'Include in session')
                                : (isAr ? 'استبعاد من الجلسة' : 'Exclude from session')
                            }
                            className={`p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center ${
                              contact.excludedFromSession ? 'text-amber-500' : 'text-slate-400'
                            }`}
                          >
                            <UserCheck className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => onDeleteContact(contact.id)}
                            title={t.contacts.delete}
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card List View (Visible on mobile < sm) */}
        <div className="sm:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {paginatedContacts.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              {t.contacts.noContacts}
            </div>
          ) : (
            paginatedContacts.map((contact, index) => {
              const itemNumber = (currentPage - 1) * pageSize + index + 1;
              return (
                <div
                  key={contact.id}
                  className={`p-3.5 space-y-2.5 transition ${
                    contact.excludedFromSession ? 'opacity-50 bg-slate-50/50 dark:bg-slate-900/50' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(contact.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds((prev) => [...prev, contact.id]);
                          } else {
                            setSelectedIds((prev) => prev.filter((id) => id !== contact.id));
                          }
                        }}
                        className="w-4 h-4 rounded text-emerald-600 cursor-pointer shrink-0"
                      />
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        #{itemNumber}
                      </span>
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {contact.name || (isAr ? 'بدون اسم' : 'Unnamed')}
                      </h4>
                      {contact.countryCode && (
                        <span
                          title={isAr ? getCountryInfo(contact.countryCode).nameAr : getCountryInfo(contact.countryCode).nameEn}
                          className="text-xs shrink-0"
                        >
                          {getCountryInfo(contact.countryCode).flag}
                        </span>
                      )}
                      {onUpdateContactCategory ? (
                        <select
                          value={contact.category || 'عام'}
                          onChange={(e) => onUpdateContactCategory(contact.id, e.target.value)}
                          aria-label={isAr ? 'تصنيف جهة الاتصال' : 'Contact category'}
                          className="text-[11px] font-semibold bg-emerald-50 dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-md px-1.5 py-0.5 outline-hidden cursor-pointer shrink-0"
                        >
                          {allCategories.map((cat) => (
                            <option key={cat} value={cat} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                              🏷️ {cat}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                          🏷️ {contact.category || 'عام'}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      {contact.messagingStatus === 'sent' ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                          {isAr ? 'تم الإرسال' : 'Sent'}
                        </span>
                      ) : contact.messagingStatus === 'skipped' ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                          {isAr ? 'تم التخطي' : 'Skipped'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500">
                          {isAr ? 'لم يُرسل' : 'Unsent'}
                        </span>
                      )}

                      {contact.isValidPhone ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                          {isAr ? 'صالح' : 'Valid'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400">
                          {isAr ? 'غير صالح' : 'Invalid'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Phone & Company */}
                  <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl">
                    <div className="min-w-0">
                      <p dir="ltr" className="font-mono font-bold text-emerald-700 dark:text-emerald-400 text-sm text-left rtl:text-right">
                        {contact.isValidPhone
                          ? (contact.internationalPhone || contact.normalizedPhone)
                          : contact.originalPhone}
                      </p>
                      {contact.company && (
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {contact.company}
                        </p>
                      )}
                    </div>

                    {contact.isValidPhone && (
                      <a
                        href={`https://wa.me/${(contact.normalizedPhone || '').replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition flex items-center gap-1 shrink-0 min-h-[36px]"
                      >
                        {isAr ? 'واتساب' : 'WhatsApp'}
                      </a>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      onClick={() => onToggleExclude(contact.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer min-h-[40px] ${
                        contact.excludedFromSession
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>
                        {contact.excludedFromSession
                          ? (isAr ? 'تضمين' : 'Include')
                          : (isAr ? 'استبعاد' : 'Exclude')}
                      </span>
                    </button>

                    <button
                      onClick={() => onDeleteContact(contact.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/50 transition cursor-pointer min-h-[40px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.contacts.delete}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination controls */}
        {totalPages > 1 && (
          <div className="p-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              {isAr
                ? `صفحة ${currentPage} من ${totalPages} (${filteredContacts.length} إجمالي)`
                : `Page ${currentPage} of ${totalPages} (${filteredContacts.length} total)`}
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={currentPage <= 1}
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                {isAr ? 'السابق' : 'Previous'}
              </button>
              <button
                disabled={currentPage >= totalPages}
                onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                {isAr ? 'التالي' : 'Next'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
