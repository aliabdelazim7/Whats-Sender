import React, { useState } from 'react';
import { ShieldCheck, Trash2, Check, Globe, Sun, Cloud, RefreshCw, LogOut, LogIn } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';

interface SettingsViewProps {
  onClearAllLocalData: () => Promise<void>;
  userEmail?: string | null;
  onSyncNow?: () => Promise<void>;
  onSignOut?: () => void;
  onRequestSignIn?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  onClearAllLocalData,
  userEmail,
  onSyncNow,
  onSignOut,
  onRequestSignIn,
}) => {
  const { settings, updateSettings, t } = useSettings();
  const [clearedNotice, setClearedNotice] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isAr = settings.language === 'ar';

  const handleClear = async () => {
    if (window.confirm(t.settings.confirmClearAll)) {
      await onClearAllLocalData();
      setClearedNotice(true);
      setTimeout(() => setClearedNotice(false), 4000);
    }
  };

  const handleManualSync = async () => {
    if (!onSyncNow) return;
    setSyncingNow(true);
    setSyncNotice(null);
    try {
      await onSyncNow();
      setSyncNotice(
        isAr
          ? 'تمت مزامنة كافة البيانات مع Supabase بنجاح!'
          : 'All data synced with Supabase successfully!'
      );
      setTimeout(() => setSyncNotice(null), 4000);
    } catch (e: any) {
      alert(e?.message || (isAr ? 'فشلت المزامنة' : 'Sync failed'));
    } finally {
      setSyncingNow(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.settings.title}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {isAr
            ? 'التخصيص المحلي، التفضيلات، والمزامنة السحابية عبر Supabase.'
            : 'Local configuration, preferences, and Supabase cloud sync.'}
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xs space-y-6">
        {/* Supabase Cloud Account & Realtime Sync */}
        <div className="pb-6 border-b border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Cloud className="w-4 h-4 text-emerald-600" />
                <span>{isAr ? 'المزامنة السحابية الفورية (Supabase)' : 'Real-Time Cloud Sync (Supabase)'}</span>
              </h3>
              {userEmail ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr ? 'الحساب المتصل: ' : 'Connected account: '}
                  <strong dir="ltr" className="text-emerald-600 dark:text-emerald-400 font-mono">
                    {userEmail}
                  </strong>
                </p>
              ) : (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  {isAr
                    ? 'أنت تعمل حالياً بالوضع المحلي فقط. سجّل دخولك لمزامنة بياناتك عبر كل الأجهزة.'
                    : 'You are currently in offline local mode. Sign in to sync across devices.'}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {userEmail && onSyncNow && (
                <button
                  type="button"
                  disabled={syncingNow}
                  onClick={handleManualSync}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 cursor-pointer transition disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                  <span>{isAr ? 'مزامنة فورية الآن' : 'Sync Now'}</span>
                </button>
              )}

              {userEmail && onSignOut ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer transition"
                >
                  <LogOut className="w-3.5 h-3.5 text-red-500" />
                  <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
                </button>
              ) : (
                onRequestSignIn && (
                  <button
                    type="button"
                    onClick={onRequestSignIn}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer transition"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تسجيل الدخول للمزامنة' : 'Sign In to Sync'}</span>
                  </button>
                )
              )}
            </div>
          </div>

          {syncNotice && (
            <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600" />
              <span>{syncNotice}</span>
            </div>
          )}
        </div>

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
                  ? 'يمسح جميع البيانات من الجهاز ومن حسابك السحابي في Supabase.'
                  : 'Wipes all contacts, templates, categories, and sessions locally and in Supabase.'}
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
