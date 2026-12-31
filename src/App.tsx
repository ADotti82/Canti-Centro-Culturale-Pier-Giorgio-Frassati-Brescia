import {onAuthStateChanged, type User} from 'firebase/auth';
import {
  AlertTriangle,
  AudioWaveform,
  BookOpen,
  Check,
  Heart,
  Home,
  ListMusic,
  RotateCcw,
  Settings,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AdminDashboard} from './components/AdminDashboard';
import {CelebrationMode} from './components/CelebrationMode';
import {FavoritesView} from './components/FavoritesView';
import {HomeView} from './components/HomeView';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PWAInstallButton} from './components/PWAInstallButton';
import {RepertoireView} from './components/RepertoireView';
import {SetlistsView} from './components/SetlistsView';
import {SettingsView} from './components/SettingsView';
import {ShareSheetModal} from './components/ShareSheetModal';
import {SongReaderView} from './components/SongReaderView';
import {TunerView} from './components/TunerView';
import {auth} from './firebase';
import {
  completeGoogleRedirectSignIn,
  DEFAULT_REPERTOIRE_META,
  ensureUserProfile,
  fetchRepertoireMeta,
  fetchSharedSetlist,
  fetchSongOverridesWithStatus,
  hasPendingGoogleRedirect,
  type FormattedAuthError,
  type SyncRepertoireOptions,
} from './lib/cloudService';
import {
  loadSyncCacheFromIndexedDb,
  saveOverridesToIndexedDb,
} from './lib/overrideCache';
import {
  buildSetlistShareUrl,
  buildSongShareUrl,
  buildTabShareUrl,
  getTabShareMeta,
  parseSetlistLinkFromSearch,
  parseSongLinkFromSearch,
  parseTabFromSearch,
  registerShareFallbackHandler,
  sharePageLink,
  type SharePayload,
} from './lib/share';
import {BASE_REPERTOIRE, buildMergedRepertoire} from './lib/songData';
import {
  DEFAULT_SETTINGS,
  loadCachedOverrides,
  loadFavorites,
  loadRecents,
  loadSetlists,
  loadSettings,
  loadTranspositions,
  saveFavorites,
  saveRecents,
  saveSetlists,
  saveSettings,
  saveTranspositions,
} from './lib/storage';
import type {
  AppTab,
  DisplaySettings,
  EnrichedSong,
  RepertoireMeta,
  Setlist,
  SetlistItem,
  SharedSetlistPayload,
  SongOverride,
  UserProfile,
} from './lib/types';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window !== 'undefined') {
      const fromUrl = parseTabFromSearch(window.location.search);
      if (fromUrl) return fromUrl;
      if (hasPendingGoogleRedirect()) return 'admin';
    }
    return 'home';
  });
  const [selectedSongId, setSelectedSongId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return parseSongLinkFromSearch(window.location.search)?.songId ?? null;
    }
    return null;
  });
  const [repertoireSearchSeed, setRepertoireSearchSeed] = useState('');
  const [pageShareFeedback, setPageShareFeedback] = useState<string | null>(null);

  // Persisted local user preferences & personal data
  const [settings, setSettings] = useState<DisplaySettings>(loadSettings);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);
  const [recents, setRecents] = useState<string[]>(loadRecents);
  const [setlists, setSetlists] = useState<Setlist[]>(loadSetlists);
  const [activeSetlistId, setActiveSetlistId] = useState<string | null>(
    () => loadSetlists()[0]?.id || null,
  );
  const [transpositions, setTranspositions] = useState<Record<string, number>>(() => {
    const saved = loadTranspositions();
    if (typeof window !== 'undefined') {
      const linked = parseSongLinkFromSearch(window.location.search);
      if (linked && linked.transpose !== undefined) {
        return {...saved, [linked.songId]: linked.transpose};
      }
    }
    return saved;
  });

  // Cloud repertoire overrides & meta (merged seamlessly over all 253 local songs)
  const [overrides, setOverrides] = useState<Record<string, SongOverride>>(loadCachedOverrides);
  const cloudSyncedRef = useRef(false);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [retryingCloudSync, setRetryingCloudSync] = useState(false);
  const [meta, setMeta] = useState<RepertoireMeta>(DEFAULT_REPERTOIRE_META);

  // Firebase Auth & Server-Enforced Role Profile
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [redirectResolving, setRedirectResolving] = useState(() => hasPendingGoogleRedirect());
  const [authError, setAuthError] = useState<FormattedAuthError | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [proposalSeedSong, setProposalSeedSong] = useState<EnrichedSong | null>(null);

  // Shared Setlist (?scalettaData=... autonomous link or legacy ?scaletta=<id>)
  const [sharedSetlist, setSharedSetlist] = useState<SharedSetlistPayload | null>(() => {
    if (typeof window === 'undefined') return null;
    return parseSetlistLinkFromSearch(window.location.search)?.payload ?? null;
  });
  const [sharedSetlistCloudId, setSharedSetlistCloudId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const parsed = parseSetlistLinkFromSearch(window.location.search);
    return parsed?.payload ? null : parsed?.cloudShareId ?? null;
  });
  const [sharedSetlistError, setSharedSetlistError] = useState<string | null>(null);

  // Celebration Mode state
  const [celebrationState, setCelebrationState] = useState<{
    title: string;
    items: SetlistItem[];
    initialIndex: number;
  } | null>(null);

  // Universal Quick Share Sheet fallback (opens if native OS share is unavailable or blocked)
  const [shareSheetPayload, setShareSheetPayload] = useState<SharePayload | null>(null);
  useEffect(() => registerShareFallbackHandler(setShareSheetPayload), []);

  // Merged 253+ songs repertoire
  const songs = useMemo(
    () => buildMergedRepertoire(BASE_REPERTOIRE, overrides),
    [overrides],
  );

  const selectedSong = useMemo(
    () => (selectedSongId ? songs.find((s) => s.id === selectedSongId) || null : null),
    [songs, selectedSongId],
  );

  // Theme application (light / dark / system)
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const useDark =
        settings.theme === 'dark' || (settings.theme === 'system' && media.matches);
      root.classList.toggle('dark', useDark);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings.theme]);

  // Keep clean shareable URL in sync with open song, shared setlist, or active section
  const activeSongTranspose = selectedSongId ? transpositions[selectedSongId] ?? 0 : 0;
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let targetUrl: string;
    if (selectedSongId) {
      targetUrl = buildSongShareUrl(selectedSongId, activeSongTranspose);
    } else if (activeTab === 'setlists' && sharedSetlist) {
      if (sharedSetlistCloudId) {
        const url = new URL(window.location.href);
        url.pathname = '/';
        url.search = '';
        url.hash = '';
        url.searchParams.set('scaletta', sharedSetlistCloudId);
        targetUrl = url.toString();
      } else {
        targetUrl = buildSetlistShareUrl(sharedSetlist);
      }
    } else if (activeTab === 'setlists' && sharedSetlistCloudId) {
      // Preserve legacy ?scaletta=<id> while still fetching it
      return;
    } else {
      targetUrl = buildTabShareUrl(activeTab);
    }

    if (window.location.href !== targetUrl) {
      try {
        window.history.replaceState({}, '', targetUrl);
      } catch {
        // Ignore restricted history APIs
      }
    }
  }, [selectedSongId, activeSongTranspose, activeTab, sharedSetlist, sharedSetlistCloudId]);

  // Support browser back/forward navigation across URL deep links (songs, setlists, tabs)
  useEffect(() => {
    const onPopState = () => {
      const linkedSong = parseSongLinkFromSearch(window.location.search);
      if (linkedSong) {
        setSelectedSongId(linkedSong.songId);
        if (linkedSong.transpose !== undefined) {
          setTranspositions((prev) => ({
            ...prev,
            [linkedSong.songId]: linkedSong.transpose!,
          }));
        }
        return;
      }
      setSelectedSongId(null);

      const linkedSetlist = parseSetlistLinkFromSearch(window.location.search);
      if (linkedSetlist?.payload) {
        setSharedSetlist(linkedSetlist.payload);
        setSharedSetlistCloudId(null);
        setSharedSetlistError(null);
        setActiveTab('setlists');
        return;
      }

      const tabFromUrl = parseTabFromSearch(window.location.search);
      setActiveTab(tabFromUrl || 'home');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const syncCloudRepertoire = useCallback(async (options?: SyncRepertoireOptions) => {
    const syncResult = await fetchSongOverridesWithStatus(options);
    if (syncResult.syncedFromCloud) {
      cloudSyncedRef.current = true;
      setOverrides(syncResult.overrides);
      setCloudSyncError(null);
      if (syncResult.skippedDueToCooldown) {
        if (syncResult.cachedMeta) {
          setMeta(syncResult.cachedMeta);
        }
      } else {
        const cloudMeta = await fetchRepertoireMeta(syncResult.cachedMeta);
        setMeta(cloudMeta);
      }
    } else {
      // Never downgrade an already populated in-memory repertoire with a failed fetch
      setOverrides((prev) =>
        Object.keys(prev).length === 0 && Object.keys(syncResult.overrides).length > 0
          ? syncResult.overrides
          : prev,
      );
      if (syncResult.cachedMeta) {
        setMeta(syncResult.cachedMeta);
      }
      setCloudSyncError(syncResult.errorMessage);
    }
  }, []);

  // Hydrate high-capacity IndexedDB cache + run quota-efficient incremental cloud sync
  useEffect(() => {
    let active = true;

    void loadSyncCacheFromIndexedDb().then((snapshot) => {
      if (!active || cloudSyncedRef.current) return;
      if (Object.keys(snapshot.overrides).length > 0) {
        setOverrides(snapshot.overrides);
      }
      if (snapshot.meta) {
        setMeta(snapshot.meta);
      }
    });

    void syncCloudRepertoire();

    const parsedLink = parseSetlistLinkFromSearch(window.location.search);
    if (parsedLink?.cloudShareId && !parsedLink.payload) {
      setActiveTab('setlists');
      void fetchSharedSetlist(parsedLink.cloudShareId)
        .then((payload) => {
          if (!active) return;
          if (payload) {
            setSharedSetlist(payload);
            setSharedSetlistCloudId(parsedLink.cloudShareId!);
            setSharedSetlistError(null);
            setActiveTab('setlists');
          } else {
            setSharedSetlistCloudId(null);
            setSharedSetlistError('La scaletta condivisa non è stata trovata.');
          }
        })
        .catch(() => {
          if (!active) return;
          setSharedSetlistCloudId(null);
          setSharedSetlistError(
            'Impossibile scaricare questo vecchio link cloud (rete assente o quota Firestore temporaneamente esaurita). Chiedi di ricondividerla con il nuovo link autonomo.',
          );
        });
    }
    return () => {
      active = false;
    };
  }, [syncCloudRepertoire]);

  const loadProfileForUser = useCallback(async (user: User) => {
    setProfileError(null);
    try {
      const prof = await ensureUserProfile(user);
      setUserProfile(prof);
    } catch {
      setUserProfile(null);
      setProfileError(
        'Accesso Google completato, ma non è stato possibile caricare il profilo dal server. Controlla la connessione e premi Riprova.',
      );
    }
  }, []);

  // Auth listener + Google redirect completion on startup
  useEffect(() => {
    let active = true;

    void completeGoogleRedirectSignIn().then(async (res) => {
      if (!active) return;
      if (res.wasPendingRedirect) {
        setActiveTab('admin');
      }
      if (res.error) {
        setAuthError(res.error);
      } else if (res.user) {
        setAuthError(null);
        setFirebaseUser(res.user);
        await loadProfileForUser(res.user);
      }
      if (active) {
        setRedirectResolving(false);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      if (user) {
        setAuthError(null);
        await loadProfileForUser(user);
      } else {
        setUserProfile(null);
        setProfileError(null);
      }
      if (active) {
        setAuthLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadProfileForUser]);

  const handleRetryProfile = useCallback(async () => {
    if (!firebaseUser) return;
    await loadProfileForUser(firebaseUser);
  }, [firebaseUser, loadProfileForUser]);

  // State updaters with immediate localStorage persistence
  const updateSettings = useCallback((patch: Partial<DisplaySettings>) => {
    setSettings((prev) => {
      const next = {...prev, ...patch};
      saveSettings(next);
      return next;
    });
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    saveSettings(DEFAULT_SETTINGS);
  }, []);

  const toggleFavorite = useCallback((songId: string) => {
    setFavorites((prev) => {
      const next = prev.includes(songId)
        ? prev.filter((id) => id !== songId)
        : [songId, ...prev];
      saveFavorites(next);
      return next;
    });
  }, []);

  const openSong = useCallback((songId: string, overrideTranspose?: number) => {
    setSelectedSongId(songId);
    if (overrideTranspose !== undefined) {
      setTranspositions((prev) => {
        const next = {...prev, [songId]: overrideTranspose};
        saveTranspositions(next);
        return next;
      });
    }
    setRecents((prev) => {
      const next = [songId, ...prev.filter((id) => id !== songId)].slice(0, 20);
      saveRecents(next);
      return next;
    });
    window.scrollTo({top: 0, behavior: 'instant'});
  }, []);

  const updateSetlists = useCallback((next: Setlist[]) => {
    setSetlists(next);
    saveSetlists(next);
  }, []);

  const handleAddToSetlist = useCallback(
    (setlistId: string, songId: string, transpose: number) => {
      setSetlists((prev) => {
        const next = prev.map((sl) =>
          sl.id === setlistId
            ? {
                ...sl,
                updatedAt: new Date().toISOString(),
                items: [...sl.items, {songId, note: '', transpose}],
              }
            : sl,
        );
        saveSetlists(next);
        return next;
      });
    },
    [],
  );

  const handleCreateSetlistWithSong = useCallback(
    (title: string, songId: string, transpose: number) => {
      const now = new Date().toISOString();
      const created: Setlist = {
        id: `sl_${Date.now()}`,
        title,
        notes: '',
        items: [{songId, note: '', transpose}],
        createdAt: now,
        updatedAt: now,
      };
      setSetlists((prev) => {
        const next = [created, ...prev];
        saveSetlists(next);
        return next;
      });
    },
    [],
  );

  const handleSaveSharedLocally = useCallback((shared: SharedSetlistPayload) => {
    const now = new Date().toISOString();
    const copy: Setlist = {
      id: `sl_${Date.now()}`,
      title: shared.title,
      notes: shared.notes,
      items: shared.items.map((it) => ({...it})),
      createdAt: now,
      updatedAt: now,
    };
    setSetlists((prev) => {
      const next = [copy, ...prev];
      saveSetlists(next);
      return next;
    });
  }, []);

  const handleNavigate = useCallback((tab: AppTab, initialSearch?: string) => {
    setSelectedSongId(null);
    if (initialSearch !== undefined) {
      setRepertoireSearchSeed(initialSearch);
    }
    setActiveTab(tab);
    window.scrollTo({top: 0, behavior: 'instant'});
  }, []);

  const handleShareCurrentPage = useCallback(async () => {
    let payload: {title: string; text: string; url: string};
    if (selectedSong) {
      const semi = transpositions[selectedSong.id] ?? 0;
      payload = {
        title: `${selectedSong.title} — Il popolo canta`,
        text: `Apri il canto «${selectedSong.title}» su Il popolo canta:`,
        url: buildSongShareUrl(selectedSong.id, semi),
      };
    } else if (activeTab === 'setlists' && sharedSetlist && sharedSetlist.items.length > 0) {
      const countLabel =
        sharedSetlist.items.length === 1 ? '1 canto' : `${sharedSetlist.items.length} canti`;
      payload = {
        title: `${sharedSetlist.title} — Scaletta | Il popolo canta`,
        text: `Apri la scaletta «${sharedSetlist.title}» (${countLabel}) su Il popolo canta:`,
        url: buildSetlistShareUrl(sharedSetlist),
      };
    } else if (activeTab === 'setlists') {
      const activeLocal =
        setlists.find((s) => s.id === activeSetlistId) || setlists[0] || null;
      if (activeLocal && activeLocal.items.length > 0) {
        const countLabel =
          activeLocal.items.length === 1 ? '1 canto' : `${activeLocal.items.length} canti`;
        payload = {
          title: `${activeLocal.title} — Scaletta | Il popolo canta`,
          text: `Apri la scaletta «${activeLocal.title}» (${countLabel}) su Il popolo canta:`,
          url: buildSetlistShareUrl(activeLocal),
        };
      } else {
        const tabMeta = getTabShareMeta(activeTab);
        payload = {
          title: tabMeta.title,
          text: tabMeta.text,
          url: buildTabShareUrl(activeTab),
        };
      }
    } else {
      const tabMeta = getTabShareMeta(activeTab);
      payload = {
        title: tabMeta.title,
        text: tabMeta.text,
        url: buildTabShareUrl(activeTab),
      };
    }

    const outcome = await sharePageLink(payload);
    if (outcome === 'copied') {
      setPageShareFeedback('Link copiato negli appunti');
      setTimeout(() => setPageShareFeedback(null), 2400);
    }
  }, [selectedSong, transpositions, activeTab, sharedSetlist, setlists, activeSetlistId]);

  const handleOverrideApplied = useCallback((override: SongOverride) => {
    cloudSyncedRef.current = true;
    setOverrides((prev) => {
      const next = {...prev, [override.id]: override};
      void saveOverridesToIndexedDb(next);
      return next;
    });
  }, []);

  const handleOverridesBatchApplied = useCallback((batch: SongOverride[]) => {
    if (batch.length === 0) return;
    cloudSyncedRef.current = true;
    setOverrides((prev) => {
      const next = {...prev};
      for (const item of batch) {
        next[item.id] = item;
      }
      void saveOverridesToIndexedDb(next);
      return next;
    });
  }, []);

  const handleRetryCloudSync = useCallback(async () => {
    setRetryingCloudSync(true);
    try {
      await syncCloudRepertoire({ignoreCooldown: true});
    } finally {
      setRetryingCloudSync(false);
    }
  }, [syncCloudRepertoire]);

  const handleForceFullRepertoireRefresh = useCallback(async () => {
    setRetryingCloudSync(true);
    try {
      await syncCloudRepertoire({forceFullSync: true, ignoreCooldown: true});
    } finally {
      setRetryingCloudSync(false);
    }
  }, [syncCloudRepertoire]);

  const navItems: {id: AppTab; label: string; mobileLabel: string; icon: typeof Home}[] = [
    {id: 'home', label: 'Home', mobileLabel: 'Home', icon: Home},
    {id: 'repertoire', label: 'Repertorio', mobileLabel: 'Canti', icon: BookOpen},
    {id: 'setlists', label: 'Scalette', mobileLabel: 'Scalette', icon: ListMusic},
    {id: 'favorites', label: 'Preferiti', mobileLabel: 'Preferiti', icon: Heart},
    {id: 'tuner', label: 'Accordatore', mobileLabel: 'Accorda', icon: AudioWaveform},
    {id: 'settings', label: 'Impostazioni', mobileLabel: 'Opzioni', icon: Settings},
  ];

  const canPropose =
    userProfile?.role === 'collaborator' || userProfile?.role === 'admin';

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-[#0d1517] text-stone-900 dark:text-stone-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#101a1d] z-30">
        <div className="p-5 border-b border-stone-100 dark:border-stone-800/80 flex items-center gap-3">
          <img src="/icon.svg" alt="" className="w-9 h-9 rounded-xl shrink-0" />
          <div className="min-w-0">
            <p className="font-display font-semibold text-base text-stone-900 dark:text-stone-50 truncate">
              Il popolo canta
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug line-clamp-2">
              Centro Culturale Pier Giorgio Frassati di Brescia | Canti
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Navigazione principale">
          {navItems.map(({id, label, icon: Icon}) => {
            const active = !selectedSong && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-800/10 dark:bg-teal-400/15 text-teal-900 dark:text-teal-200'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800/60 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {label}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-stone-100 dark:border-stone-800/80">
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                !selectedSong && activeTab === 'admin'
                  ? 'bg-teal-800/10 dark:bg-teal-400/15 text-teal-900 dark:text-teal-200'
                  : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800/60'
              }`}
            >
              <ShieldCheck className="w-[18px] h-[18px] shrink-0" />
              Area Collaboratori
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-stone-100 dark:border-stone-800/80 space-y-2">
          <button
            type="button"
            onClick={() => void handleShareCurrentPage()}
            className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50 dark:bg-[#0d1517] hover:bg-stone-100 dark:hover:bg-stone-800/80 text-stone-700 dark:text-stone-200 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {pageShareFeedback ? (
              <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            ) : (
              <Share2 className="w-3.5 h-3.5" />
            )}
            {pageShareFeedback || 'Condividi questa pagina'}
          </button>
          <PWAInstallButton variant="compact" />
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        <OfflineIndicator />

        {/* Compact Mobile/Tablet Top Bar for Main Views (with classic Share action) */}
        {!selectedSong && (
          <header className="lg:hidden no-print sticky top-0 z-30 bg-white/95 dark:bg-[#101a1d]/95 backdrop-blur-md border-b border-stone-200/80 dark:border-stone-800 px-4 py-2.5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            >
              <img src="/icon.svg" alt="" className="w-7 h-7 rounded-lg shrink-0" />
              <span className="font-display font-semibold text-base text-stone-900 dark:text-stone-50 truncate">
                Il popolo canta
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleShareCurrentPage()}
              aria-label="Condividi link di questa pagina"
              className="min-h-[38px] px-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#131e21] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 text-xs font-medium shrink-0 transition-colors cursor-pointer"
            >
              {pageShareFeedback ? (
                <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span>{pageShareFeedback ? 'Copiato' : 'Condividi'}</span>
            </button>
          </header>
        )}

        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-10">
          {cloudSyncError && (
            <div
              role="alert"
              className="mb-4 rounded-2xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3 text-xs text-amber-950 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                <p className="leading-relaxed">{cloudSyncError}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={retryingCloudSync}
                  onClick={() => void handleRetryCloudSync()}
                  className="min-h-[34px] px-3 rounded-lg bg-amber-900/10 dark:bg-amber-400/15 hover:bg-amber-900/15 dark:hover:bg-amber-400/25 font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${retryingCloudSync ? 'animate-spin' : ''}`} />
                  {retryingCloudSync ? 'Aggiornamento…' : 'Riprova'}
                </button>
                <button
                  type="button"
                  onClick={() => setCloudSyncError(null)}
                  aria-label="Chiudi avviso sincronizzazione"
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center hover:bg-amber-900/10 dark:hover:bg-amber-400/15 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {selectedSong ? (
            <SongReaderView
              song={selectedSong}
              settings={settings}
              semitones={transpositions[selectedSong.id] ?? 0}
              isFavorite={favorites.includes(selectedSong.id)}
              setlists={setlists}
              canPropose={canPropose}
              onBack={() => setSelectedSongId(null)}
              onChangeTranspose={(next) => {
                setTranspositions((prev) => {
                  const updated = {...prev, [selectedSong.id]: next};
                  saveTranspositions(updated);
                  return updated;
                });
              }}
              onUpdateSettings={updateSettings}
              onToggleFavorite={() => toggleFavorite(selectedSong.id)}
              onAddToSetlist={(setlistId, transpose) =>
                handleAddToSetlist(setlistId, selectedSong.id, transpose)
              }
              onCreateSetlistWithSong={(title, transpose) =>
                handleCreateSetlistWithSong(title, selectedSong.id, transpose)
              }
              onOpenCelebration={() =>
                setCelebrationState({
                  title: selectedSong.title,
                  items: [
                    {
                      songId: selectedSong.id,
                      note: '',
                      transpose: transpositions[selectedSong.id] ?? 0,
                    },
                  ],
                  initialIndex: 0,
                })
              }
              onOpenProposeEdit={() => {
                setProposalSeedSong(selectedSong);
                setSelectedSongId(null);
                setActiveTab('admin');
              }}
            />
          ) : activeTab === 'home' ? (
            <HomeView
              songs={songs}
              favorites={favorites}
              recents={recents}
              setlists={setlists}
              settings={settings}
              meta={meta}
              onSelectSong={(id) => openSong(id)}
              onNavigate={handleNavigate}
              onOpenCelebrationSetlist={(sl) =>
                setCelebrationState({title: sl.title, items: sl.items, initialIndex: 0})
              }
            />
          ) : activeTab === 'repertoire' ? (
            <RepertoireView
              key={repertoireSearchSeed}
              songs={songs}
              favorites={favorites}
              settings={settings}
              initialQuery={repertoireSearchSeed}
              onSelectSong={(id) => openSong(id)}
              onToggleFavorite={toggleFavorite}
            />
          ) : activeTab === 'setlists' ? (
            <SetlistsView
              songs={songs}
              setlists={setlists}
              settings={settings}
              activeSetlistId={activeSetlistId}
              onActiveSetlistIdChange={setActiveSetlistId}
              sharedSetlist={sharedSetlist}
              sharedSetlistError={sharedSetlistError}
              onOpenSharedSetlist={(payload, cloudId) => {
                setSharedSetlist(payload);
                setSharedSetlistCloudId(cloudId ?? null);
                setSharedSetlistError(null);
              }}
              onDismissSharedSetlist={() => {
                setSharedSetlist(null);
                setSharedSetlistCloudId(null);
                setSharedSetlistError(null);
                const url = new URL(window.location.href);
                url.searchParams.delete('scaletta');
                url.searchParams.delete('scalettaData');
                url.searchParams.delete('sd');
                url.searchParams.delete('url');
                url.searchParams.delete('text');
                url.searchParams.delete('title');
                window.history.replaceState({}, '', url.toString());
              }}
              onSaveSharedLocally={handleSaveSharedLocally}
              onSaveSetlists={updateSetlists}
              onSelectSong={(id, transpose) => openSong(id, transpose)}
              onLaunchCelebration={(sl) =>
                setCelebrationState({title: sl.title, items: sl.items, initialIndex: 0})
              }
            />
          ) : activeTab === 'favorites' ? (
            <FavoritesView
              songs={songs}
              favorites={favorites}
              settings={settings}
              onSelectSong={(id) => openSong(id)}
              onToggleFavorite={toggleFavorite}
            />
          ) : activeTab === 'tuner' ? (
            <TunerView />
          ) : activeTab === 'settings' ? (
            <SettingsView
              settings={settings}
              songs={songs}
              meta={meta}
              onUpdateSettings={updateSettings}
              onResetSettings={resetSettings}
              onRefreshRepertoire={handleForceFullRepertoireRefresh}
              onOpenAdmin={() => handleNavigate('admin')}
            />
          ) : (
            <AdminDashboard
              firebaseUser={firebaseUser}
              profile={userProfile}
              authLoading={authLoading || redirectResolving}
              redirectResolving={redirectResolving}
              initialAuthError={authError}
              onClearInitialAuthError={() => setAuthError(null)}
              profileError={profileError}
              onRetryProfile={handleRetryProfile}
              songs={songs}
              meta={meta}
              initialProposalSong={proposalSeedSong}
              onClearInitialProposalSong={() => setProposalSeedSong(null)}
              onOverrideApplied={handleOverrideApplied}
              onOverridesBatchApplied={handleOverridesBatchApplied}
              onMetaUpdated={setMeta}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Navigazione inferiore"
        className="lg:hidden no-print fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#101a1d]/95 backdrop-blur-md border-t border-stone-200/80 dark:border-stone-800 pb-safe"
      >
        <div className="grid grid-cols-6 h-16 max-w-xl mx-auto">
          {navItems.map(({id, mobileLabel, icon: Icon}) => {
            const active = !selectedSong && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium tracking-tight transition-colors cursor-pointer ${
                  active
                    ? 'text-teal-800 dark:text-teal-300'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                <Icon className="w-[20px] h-[20px]" strokeWidth={active ? 2.25 : 1.75} />
                <span>{mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Fullscreen Celebration Mode Overlay */}
      {celebrationState && (
        <CelebrationMode
          title={celebrationState.title}
          items={celebrationState.items}
          songs={songs}
          settings={settings}
          initialIndex={celebrationState.initialIndex}
          onClose={() => setCelebrationState(null)}
        />
      )}

      {/* Quick Share Sheet Modal (fallback when native OS share is unavailable or blocked) */}
      {shareSheetPayload && (
        <ShareSheetModal
          payload={shareSheetPayload}
          onClose={() => setShareSheetPayload(null)}
        />
      )}
    </div>
  );
}
