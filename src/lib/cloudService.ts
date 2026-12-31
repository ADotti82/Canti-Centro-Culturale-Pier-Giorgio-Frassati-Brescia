import {
  browserPopupRedirectResolver,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {normalizeSongCategories} from './categories';
import {
  loadSyncCacheFromIndexedDb,
  saveRepertoireMetaToIndexedDb,
  saveSyncCacheToIndexedDb,
  type CloudSyncState,
} from './overrideCache';
import {slugifySongId} from './songData';
import type {
  ProposalDoc,
  ProposalType,
  RawSong,
  RepertoireMeta,
  RevisionAction,
  RevisionDoc,
  Setlist,
  SharedSetlistPayload,
  SongLine,
  SongOverride,
  UserProfile,
  UserRole,
} from './types';

const AUTH_REDIRECT_FLAG_KEY = 'ilpopolocanta_auth_redirect_pending';
const AUTH_REDIRECT_MAX_AGE_MS = 10 * 60 * 1000;

export interface FormattedAuthError {
  message: string;
  code: string;
  detail: string;
  suggestRedirect: boolean;
}

function makeRandomId(prefix = ''): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  const arr = new Uint8Array(10);
  crypto.getRandomValues(arr);
  for (let i = 0; i < arr.length; i++) {
    out += chars[arr[i] % chars.length];
  }
  return prefix ? `${prefix}_${out}` : out;
}

export function getCollaboratorAreaUrl(): string {
  if (typeof window === 'undefined') {
    return '/?area=collaboratori';
  }
  const url = new URL(window.location.href);
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  url.searchParams.set('area', 'collaboratori');
  return url.toString();
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches ||
      (window.navigator as {standalone?: boolean}).standalone === true
    );
  } catch {
    return false;
  }
}

export function getAuthEnvironmentLabel(): string {
  if (isRunningInIframe()) return 'Finestra incorporata';
  if (isStandalonePwa()) return 'PWA installata';
  return 'Scheda browser';
}

export function hasPendingGoogleRedirect(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(AUTH_REDIRECT_FLAG_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || Date.now() - ts > AUTH_REDIRECT_MAX_AGE_MS) {
      window.sessionStorage.removeItem(AUTH_REDIRECT_FLAG_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function markPendingGoogleRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(AUTH_REDIRECT_FLAG_KEY, String(Date.now()));
  } catch {
    // Ignore restricted sessionStorage
  }
}

function clearPendingGoogleRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(AUTH_REDIRECT_FLAG_KEY);
  } catch {
    // Ignore restricted sessionStorage
  }
}

export function formatGoogleAuthErrorDetails(error: unknown): FormattedAuthError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as {code?: unknown}).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const lower = rawMessage.toLowerCase();
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const inIframe = isRunningInIframe();
  const standalone = isStandalonePwa();
  const envLabel = getAuthEnvironmentLabel();
  const detail = `${code || 'errore-non-classificato'} · ${envLabel}${host ? ` · ${host}` : ''}`;

  let message: string;
  let suggestRedirect = false;

  switch (code) {
    case 'auth/popup-closed-by-user':
      message = standalone
        ? 'La finestra popup di Google si è chiusa prima di completare l’accesso (succede spesso nelle app installate su PC). Usa «Accedi nella stessa scheda» qui sotto.'
        : 'Hai chiuso la finestra di accesso Google prima di completare il login. Riprova oppure usa «Accedi nella stessa scheda».';
      suggestRedirect = !inIframe;
      break;
    case 'auth/cancelled-popup-request':
      message =
        'Un’altra richiesta di accesso Google ha interrotto il popup. Riprova tra un istante oppure usa «Accedi nella stessa scheda».';
      suggestRedirect = !inIframe;
      break;
    case 'auth/popup-blocked':
      message =
        'Il browser o l’app installata ha bloccato la finestra popup di Google. Usa «Accedi nella stessa scheda (senza popup)» qui sotto.';
      suggestRedirect = !inIframe;
      break;
    case 'auth/unauthorized-domain':
      message = `Il dominio «${host}» non è autorizzato per l’accesso Google in Firebase. Autorizza questo dominio nella console Firebase (Authentication → Settings → Authorized domains) oppure apri l’app dall’indirizzo autorizzato.`;
      suggestRedirect = false;
      break;
    case 'auth/operation-not-supported-in-this-environment':
      message =
        'Questo ambiente non supporta il popup di accesso Google. Usa «Accedi nella stessa scheda» oppure apri l’Area Collaboratori in una normale scheda del browser.';
      suggestRedirect = !inIframe;
      break;
    case 'auth/web-storage-unsupported':
      message =
        'I cookie o lo storage locale del browser risultano bloccati. Abilita i cookie per questo sito oppure apri l’Area Collaboratori in una scheda normale di Chrome/Edge.';
      suggestRedirect = false;
      break;
    case 'auth/network-request-failed':
      message = 'Connessione Internet assente o instabile. Verifica la rete e riprova.';
      suggestRedirect = false;
      break;
    case 'auth/internal-error':
    case 'auth/bad-request':
      message = standalone
        ? 'La finestra popup non è riuscita a comunicare con l’app installata su PC. Usa «Accedi nella stessa scheda (senza popup)» qui sotto.'
        : 'Il browser non è riuscito a completare lo stato della finestra di accesso Google. Prova «Accedi nella stessa scheda» oppure apri l’app in una nuova scheda normale.';
      suggestRedirect = !inIframe;
      break;
    case 'auth/missing-initial-state':
      message =
        'Il browser ha bloccato lo stato di sessione durante il rientro da Google (protezione cookie di terze parti). Apri l’Area Collaboratori in una scheda normale di Chrome/Edge e riprova.';
      suggestRedirect = false;
      break;
    case 'auth/redirect-cancelled-by-user':
      message =
        'L’accesso Google nella stessa scheda è stato annullato prima del completamento. Riprova quando sei pronto.';
      suggestRedirect = !inIframe;
      break;
    case 'auth/redirect-operation-pending':
      message =
        'È già in corso un accesso Google. Attendi qualche secondo o ricarica la pagina.';
      suggestRedirect = false;
      break;
    case 'auth/operation-not-allowed':
      message =
        'L’accesso con Google non risulta abilitato in Firebase Authentication per questo progetto.';
      suggestRedirect = false;
      break;
    case 'auth/app-not-authorized':
    case 'auth/invalid-api-key':
      message = 'Configurazione Firebase non autorizzata per questo indirizzo.';
      suggestRedirect = false;
      break;
    case 'auth/user-disabled':
      message = 'Questo account Google è stato disabilitato nella console Firebase.';
      suggestRedirect = false;
      break;
    case 'auth/timeout':
      message = 'Tempo scaduto durante il collegamento con Google. Riprova tra qualche secondo.';
      suggestRedirect = !inIframe;
      break;
    default:
      if (lower.includes('invalid') || lower.includes('missing initial state')) {
        message =
          'La finestra di accesso Google ha restituito uno stato non valido (succede spesso in PWA su PC o con blocco cookie di terze parti). Prova «Accedi nella stessa scheda» oppure apri il link in una scheda normale del browser.';
        suggestRedirect = !inIframe;
      } else if (standalone) {
        message =
          'Il popup di accesso Google non è andato a buon fine nell’app installata su PC. Prova «Accedi nella stessa scheda (senza popup)» oppure apri l’Area Collaboratori nel browser normale.';
        suggestRedirect = !inIframe;
      } else {
        message =
          'Accesso con Google non riuscito. Prova «Accedi nella stessa scheda (senza popup)» oppure apri il link in una normale scheda di Chrome, Edge o Safari.';
        suggestRedirect = !inIframe;
      }
      break;
  }

  return {
    message,
    code: code || 'unknown',
    detail,
    suggestRedirect,
  };
}

export function formatGoogleAuthError(error: unknown): string {
  return formatGoogleAuthErrorDetails(error).message;
}

const NON_FALLBACK_AUTH_CODES = new Set([
  'auth/unauthorized-domain',
  'auth/network-request-failed',
  'auth/operation-not-allowed',
  'auth/app-not-authorized',
  'auth/invalid-api-key',
  'auth/user-disabled',
  'auth/web-storage-unsupported',
]);

const ALWAYS_FALLBACK_POPUP_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/internal-error',
  'auth/bad-request',
]);

export async function signInWithGoogleRedirect(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.history.replaceState({}, '', getCollaboratorAreaUrl());
    } catch {
      // Ignore history restrictions
    }
  }
  markPendingGoogleRedirect();
  try {
    await signInWithRedirect(auth, googleProvider, browserPopupRedirectResolver);
  } catch (err) {
    clearPendingGoogleRedirect();
    throw err;
  }
}

export interface GoogleSignInOutcome {
  user: User | null;
  redirected: boolean;
}

let inFlightGoogleSignIn: Promise<GoogleSignInOutcome> | null = null;

export async function signInWithGoogle(): Promise<GoogleSignInOutcome> {
  if (inFlightGoogleSignIn) {
    return inFlightGoogleSignIn;
  }
  const startedAt = Date.now();
  inFlightGoogleSignIn = (async () => {
    try {
      const result = await signInWithPopup(
        auth,
        googleProvider,
        browserPopupRedirectResolver,
      );
      clearPendingGoogleRedirect();
      return {user: result.user, redirected: false};
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as {code?: unknown}).code || '')
          : '';
      const elapsedMs = Date.now() - startedAt;
      const inIframe = isRunningInIframe();
      const standalone = isStandalonePwa();

      const shouldAutoFallbackToRedirect =
        !inIframe &&
        !NON_FALLBACK_AUTH_CODES.has(code) &&
        (ALWAYS_FALLBACK_POPUP_CODES.has(code) ||
          (standalone &&
            (code === 'auth/cancelled-popup-request' ||
              (code === 'auth/popup-closed-by-user' && elapsedMs < 2200) ||
              !code)));

      if (shouldAutoFallbackToRedirect) {
        await signInWithGoogleRedirect();
        return {user: null, redirected: true};
      }
      throw err;
    }
  })().finally(() => {
    inFlightGoogleSignIn = null;
  });
  return inFlightGoogleSignIn;
}

export interface RedirectSignInResolution {
  user: User | null;
  error: FormattedAuthError | null;
  wasPendingRedirect: boolean;
}

export async function completeGoogleRedirectSignIn(): Promise<RedirectSignInResolution> {
  const wasPendingRedirect = hasPendingGoogleRedirect();
  try {
    const result = await getRedirectResult(auth, browserPopupRedirectResolver);
    clearPendingGoogleRedirect();
    if (result?.user) {
      return {user: result.user, error: null, wasPendingRedirect};
    }
    if (wasPendingRedirect && !auth.currentUser) {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const envLabel = getAuthEnvironmentLabel();
      return {
        user: null,
        wasPendingRedirect: true,
        error: {
          code: 'auth/redirect-no-session',
          detail: `auth/redirect-no-session · ${envLabel}${host ? ` · ${host}` : ''}`,
          suggestRedirect: false,
          message:
            'Sei rientrato da Google ma il browser non ha mantenuto la sessione (accade spesso nelle PWA o nei browser con blocco dei cookie di terze parti). Apri l’Area Collaboratori in una normale scheda di Chrome o Edge con il link qui sotto.',
        },
      };
    }
    return {user: auth.currentUser, error: null, wasPendingRedirect};
  } catch (err) {
    clearPendingGoogleRedirect();
    return {
      user: null,
      error: formatGoogleAuthErrorDetails(err),
      wasPendingRedirect,
    };
  }
}

export async function signOutAccount(): Promise<void> {
  clearPendingGoogleRedirect();
  await signOut(auth);
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      // Ensure bootstrapped admin email always displays admin role in UI too
      if (
        user.email === BOOTSTRAP_ADMIN_EMAIL &&
        user.emailVerified &&
        data.role !== 'admin'
      ) {
        await updateDoc(ref, {
          role: 'admin',
          displayName: user.displayName || data.displayName || 'Amministratore',
          updatedAt: serverTimestamp(),
        });
        return {...data, role: 'admin'};
      }
      return data;
    }

    const isBootstrap =
      user.email === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified === true;
    const newProfile = {
      uid: user.uid,
      email: user.email || '',
      displayName: (user.displayName || user.email?.split('@')[0] || 'Utente').slice(0, 120),
      role: (isBootstrap ? 'admin' : 'viewer') as UserRole,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newProfile);
    return {
      uid: newProfile.uid,
      email: newProfile.email,
      displayName: newProfile.displayName,
      role: newProfile.role,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function updateUserRole(
  targetUid: string,
  role: UserRole,
  displayName?: string,
): Promise<void> {
  const ref = doc(db, 'users', targetUid);
  try {
    const payload: Record<string, unknown> = {
      role,
      updatedAt: serverTimestamp(),
    };
    if (displayName !== undefined) {
      payload.displayName = displayName.slice(0, 120);
    }
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export interface SongOverridesSyncResult {
  overrides: Record<string, SongOverride>;
  syncedFromCloud: boolean;
  errorMessage: string | null;
  isQuotaError: boolean;
  totalDocs: number;
  fetchedDocs: number;
  mode: 'cooldown' | 'delta' | 'full' | 'cache_fallback';
  skippedDueToCooldown: boolean;
  cachedMeta: RepertoireMeta | null;
}

export interface SyncRepertoireOptions {
  /** Forces a complete paginated download of every cloud song document. */
  forceFullSync?: boolean;
  /** Bypasses the automatic cooldown window (e.g. when user clicks Riprova). */
  ignoreCooldown?: boolean;
}

const SONGS_PAGE_SIZE = 400;
const SONGS_MAX_PAGES = 25; // Up to 10,000 cloud song documents
const SYNC_COOLDOWN_MS = 5 * 60 * 1000; // Avoid redundant Firestore queries on rapid reloads

interface ServerCursor {
  seconds: number;
  nanoseconds: number;
}

function extractFirestoreTimestamp(value: unknown): ServerCursor | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as {seconds?: unknown; nanoseconds?: unknown};
  if (
    typeof candidate.seconds === 'number' &&
    Number.isFinite(candidate.seconds) &&
    typeof candidate.nanoseconds === 'number' &&
    Number.isFinite(candidate.nanoseconds)
  ) {
    return {seconds: candidate.seconds, nanoseconds: candidate.nanoseconds};
  }
  return null;
}

function isNewerCursor(a: ServerCursor, b: ServerCursor | null): boolean {
  if (!b) return true;
  if (a.seconds !== b.seconds) return a.seconds > b.seconds;
  return a.nanoseconds > b.nanoseconds;
}

export async function fetchSongOverridesWithStatus(
  options: SyncRepertoireOptions = {},
): Promise<SongOverridesSyncResult> {
  const {forceFullSync = false, ignoreCooldown = false} = options;
  const snapshot = await loadSyncCacheFromIndexedDb();
  const cachedOverrides = snapshot.overrides;
  const prevSyncState = snapshot.syncState;
  const cachedMeta = snapshot.meta;

  // 1. Cooldown fast-path: 0 Firestore reads when we already synced recently
  if (
    !forceFullSync &&
    !ignoreCooldown &&
    prevSyncState?.hasFullBaseline &&
    typeof prevSyncState.lastSuccessfulSyncAtMs === 'number' &&
    Date.now() - prevSyncState.lastSuccessfulSyncAtMs < SYNC_COOLDOWN_MS
  ) {
    return {
      overrides: cachedOverrides,
      syncedFromCloud: true,
      errorMessage: null,
      isQuotaError: false,
      totalDocs: Object.keys(cachedOverrides).length,
      fetchedDocs: 0,
      mode: 'cooldown',
      skippedDueToCooldown: true,
      cachedMeta,
    };
  }

  const canRunDeltaSync =
    !forceFullSync &&
    Boolean(prevSyncState?.hasFullBaseline) &&
    typeof prevSyncState?.lastDocUpdatedAtSeconds === 'number';

  try {
    if (canRunDeltaSync && prevSyncState && prevSyncState.lastDocUpdatedAtSeconds !== null) {
      // 2. Incremental Delta Sync: fetch ONLY songs created/updated/soft-deleted after our exact server cursor
      const cursorTs = new Timestamp(
        prevSyncState.lastDocUpdatedAtSeconds,
        prevSyncState.lastDocUpdatedAtNanoseconds ?? 0,
      );
      let maxCursor: ServerCursor = {
        seconds: prevSyncState.lastDocUpdatedAtSeconds,
        nanoseconds: prevSyncState.lastDocUpdatedAtNanoseconds ?? 0,
      };

      const merged: Record<string, SongOverride> = {...cachedOverrides};
      let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
      let fetchedDocs = 0;

      for (let page = 0; page < SONGS_MAX_PAGES; page++) {
        const q: Query<DocumentData> = lastDoc
          ? query(
              collection(db, 'songs'),
              where('updatedAt', '>', cursorTs),
              orderBy('updatedAt', 'asc'),
              startAfter(lastDoc),
              limit(SONGS_PAGE_SIZE),
            )
          : query(
              collection(db, 'songs'),
              where('updatedAt', '>', cursorTs),
              orderBy('updatedAt', 'asc'),
              limit(SONGS_PAGE_SIZE),
            );

        const snap = await getDocs(q);
        for (const d of snap.docs) {
          const data = d.data() as SongOverride;
          merged[d.id] = {...data, id: data.id || d.id};
          const docTs = extractFirestoreTimestamp((data as {updatedAt?: unknown}).updatedAt);
          if (docTs && isNewerCursor(docTs, maxCursor)) {
            maxCursor = docTs;
          }
        }
        fetchedDocs += snap.docs.length;

        if (snap.docs.length < SONGS_PAGE_SIZE) {
          break;
        }
        lastDoc = snap.docs[snap.docs.length - 1];
      }

      const nextSyncState: CloudSyncState = {
        hasFullBaseline: true,
        lastDocUpdatedAtSeconds: maxCursor.seconds,
        lastDocUpdatedAtNanoseconds: maxCursor.nanoseconds,
        lastSuccessfulSyncAtMs: Date.now(),
      };
      await saveSyncCacheToIndexedDb(merged, nextSyncState);

      return {
        overrides: merged,
        syncedFromCloud: true,
        errorMessage: null,
        isQuotaError: false,
        totalDocs: Object.keys(merged).length,
        fetchedDocs,
        mode: 'delta',
        skippedDueToCooldown: false,
        cachedMeta,
      };
    }

    // 3. Full Baseline Sync: runs only on first visit on a device or when explicitly forced in Settings
    const map: Record<string, SongOverride> = {};
    let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    let totalDocs = 0;
    let maxCursor: ServerCursor | null = null;

    for (let page = 0; page < SONGS_MAX_PAGES; page++) {
      const q: Query<DocumentData> = lastDoc
        ? query(
            collection(db, 'songs'),
            orderBy(documentId()),
            startAfter(lastDoc),
            limit(SONGS_PAGE_SIZE),
          )
        : query(collection(db, 'songs'), orderBy(documentId()), limit(SONGS_PAGE_SIZE));

      const snap = await getDocs(q);
      for (const d of snap.docs) {
        const data = d.data() as SongOverride;
        map[d.id] = {...data, id: data.id || d.id};
        const docTs = extractFirestoreTimestamp((data as {updatedAt?: unknown}).updatedAt);
        if (docTs && isNewerCursor(docTs, maxCursor)) {
          maxCursor = docTs;
        }
      }
      totalDocs += snap.docs.length;

      if (snap.docs.length < SONGS_PAGE_SIZE) {
        break;
      }
      lastDoc = snap.docs[snap.docs.length - 1];
    }

    // If collection is empty, anchor cursor slightly before now so subsequent visits still use delta sync
    const baselineCursor: ServerCursor = maxCursor ?? {
      seconds: Math.max(0, Math.floor(Date.now() / 1000) - 10),
      nanoseconds: 0,
    };

    const nextSyncState: CloudSyncState = {
      hasFullBaseline: true,
      lastDocUpdatedAtSeconds: baselineCursor.seconds,
      lastDocUpdatedAtNanoseconds: baselineCursor.nanoseconds,
      lastSuccessfulSyncAtMs: Date.now(),
    };

    await saveSyncCacheToIndexedDb(map, nextSyncState);
    return {
      overrides: map,
      syncedFromCloud: true,
      errorMessage: null,
      isQuotaError: false,
      totalDocs,
      fetchedDocs: totalDocs,
      mode: 'full',
      skippedDueToCooldown: false,
      cachedMeta,
    };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error || '');
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as {code?: unknown}).code || '')
        : '';
    const lower = `${code} ${rawMsg}`.toLowerCase();
    const isQuotaError =
      lower.includes('quota exceeded') ||
      lower.includes('resource-exhausted') ||
      lower.includes('free daily');

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    let errorMessage: string | null = null;
    if (isQuotaError) {
      errorMessage =
        'Quota giornaliera gratuita di Firestore temporaneamente esaurita: stai vedendo la copia salvata sul dispositivo. La quota si azzera automaticamente il giorno successivo.';
    } else if (!isOffline) {
      errorMessage =
        'Sincronizzazione cloud non riuscita: stai vedendo la copia locale salvata sul dispositivo.';
    }

    return {
      overrides: cachedOverrides,
      syncedFromCloud: false,
      errorMessage,
      isQuotaError,
      totalDocs: Object.keys(cachedOverrides).length,
      fetchedDocs: 0,
      mode: 'cache_fallback',
      skippedDueToCooldown: false,
      cachedMeta,
    };
  }
}

export async function fetchSongOverrides(): Promise<Record<string, SongOverride>> {
  const result = await fetchSongOverridesWithStatus();
  return result.overrides;
}

export const DEFAULT_REPERTOIRE_META: RepertoireMeta = {
  version: 1,
  versionLabel: '1.0 — Edizione comunitaria',
  allowDirectCollaboratorPublish: false,
};

export async function fetchRepertoireMeta(
  fallbackOverride?: RepertoireMeta | null,
): Promise<RepertoireMeta> {
  const fallback = fallbackOverride || DEFAULT_REPERTOIRE_META;
  try {
    const snap = await getDoc(doc(db, 'meta', 'repertoire'));
    if (!snap.exists()) return fallback;
    const data = snap.data() as RepertoireMeta;
    void saveRepertoireMetaToIndexedDb(data);
    return data;
  } catch {
    return fallback;
  }
}

function buildCleanSongDoc(song: RawSong, deleted: boolean, actorUid: string): Record<string, unknown> {
  const categories = normalizeSongCategories(song);
  const payload: Record<string, unknown> = {
    id: song.id,
    title: song.title.trim().slice(0, 200),
    authors: (song.authors || [])
      .map((a) => a.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 20),
    page: Math.max(0, Math.min(9999, Number(song.page) || 0)),
    lines: (song.lines || []).slice(0, 400).map((l) => ({
      chord: String(l.chord || '').slice(0, 300),
      lyric: String(l.lyric || '').slice(0, 2000),
    })),
    categories,
    deleted,
    updatedAt: serverTimestamp(),
    updatedBy: actorUid,
  };
  if (categories.length > 0) {
    payload.category = categories[0].slice(0, 80);
  }
  if (song.language?.trim()) payload.language = song.language.trim().slice(0, 40);
  if (song.key?.trim()) payload.key = song.key.trim().slice(0, 24);
  if (song.translation?.trim()) payload.translation = song.translation.trim().slice(0, 12000);
  if (song.notes?.trim()) payload.notes = song.notes.trim().slice(0, 2000);
  return payload;
}

function stripRawSnapshot(song: RawSong | null): Record<string, unknown> | null {
  if (!song) return null;
  const categories = normalizeSongCategories(song);
  const clean: Record<string, unknown> = {
    id: song.id,
    title: song.title,
    authors: song.authors || [],
    page: Number(song.page) || 0,
    lines: (song.lines || []).map((l) => ({chord: l.chord || '', lyric: l.lyric || ''})),
  };
  if (categories.length > 0) {
    clean.category = categories[0];
    clean.categories = categories;
  }
  if (song.language) clean.language = song.language;
  if (song.key) clean.key = song.key;
  if (song.translation) clean.translation = song.translation;
  if (song.notes) clean.notes = song.notes;
  return clean;
}

export async function saveOfficialSong(
  song: RawSong,
  previousSnapshot: RawSong | null,
  actor: {uid: string; name: string},
  action: RevisionAction,
  summary: string,
): Promise<SongOverride> {
  const safeId = /^[a-zA-Z0-9_-]+$/.test(song.id)
    ? song.id
    : slugifySongId(song.title, song.page);
  const songWithId: RawSong = {...song, id: safeId};
  const docPayload = buildCleanSongDoc(songWithId, false, actor.uid);

  try {
    await setDoc(doc(db, 'songs', safeId), docPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `songs/${safeId}`);
  }

  const revId = makeRandomId('rev');
  try {
    await setDoc(doc(db, 'revisions', revId), {
      songId: safeId,
      songTitle: songWithId.title.trim().slice(0, 200),
      action,
      previousSnapshot: stripRawSnapshot(previousSnapshot),
      newSnapshot: stripRawSnapshot(songWithId),
      actorUid: actor.uid,
      actorName: actor.name.slice(0, 120),
      summary: summary.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `revisions/${revId}`);
  }

  return {...songWithId, deleted: false, updatedBy: actor.uid};
}

export async function softDeleteOfficialSong(
  song: RawSong,
  actor: {uid: string; name: string},
): Promise<SongOverride> {
  const docPayload = buildCleanSongDoc(song, true, actor.uid);
  try {
    await setDoc(doc(db, 'songs', song.id), docPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `songs/${song.id}`);
  }

  const revId = makeRandomId('rev');
  try {
    await setDoc(doc(db, 'revisions', revId), {
      songId: song.id,
      songTitle: song.title.trim().slice(0, 200),
      action: 'delete',
      previousSnapshot: stripRawSnapshot(song),
      newSnapshot: null,
      actorUid: actor.uid,
      actorName: actor.name.slice(0, 120),
      summary: `Rimozione del canto "${song.title}"`,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `revisions/${revId}`);
  }

  return {...song, deleted: true, updatedBy: actor.uid};
}

export async function submitProposal(
  input: {
    type: ProposalType;
    songId: string;
    proposedTitle: string;
    proposedAuthors: string[];
    proposedPage: number;
    proposedLines: SongLine[];
    proposedCategory?: string;
    proposedCategories?: string[];
    proposedLanguage?: string;
    note: string;
  },
  actor: {uid: string; name: string},
): Promise<string> {
  const proposalId = makeRandomId('prop');
  const proposedCategories = normalizeSongCategories({
    categories: input.proposedCategories,
    category: input.proposedCategory,
  });
  const payload: Record<string, unknown> = {
    type: input.type,
    songId: input.songId && /^[a-zA-Z0-9_-]+$/.test(input.songId) ? input.songId : '',
    proposedTitle: input.proposedTitle.trim().slice(0, 200),
    proposedAuthors: input.proposedAuthors
      .map((a) => a.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 20),
    proposedPage: Math.max(0, Math.min(9999, Number(input.proposedPage) || 0)),
    proposedLines: input.proposedLines.slice(0, 400).map((l) => ({
      chord: String(l.chord || '').slice(0, 300),
      lyric: String(l.lyric || '').slice(0, 2000),
    })),
    note: input.note.trim().slice(0, 2000),
    status: 'pending',
    authorUid: actor.uid,
    authorName: actor.name.slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (proposedCategories.length > 0) {
    payload.proposedCategory = proposedCategories[0].slice(0, 80);
    payload.proposedCategories = proposedCategories;
  }
  if (input.proposedLanguage?.trim()) {
    payload.proposedLanguage = input.proposedLanguage.trim().slice(0, 40);
  }

  try {
    await setDoc(doc(db, 'proposals', proposalId), payload);
    return proposalId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `proposals/${proposalId}`);
  }
}

export async function fetchProposals(
  userUid: string,
  isAdmin: boolean,
): Promise<ProposalDoc[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'proposals'), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, 'proposals'),
          where('authorUid', '==', userUid),
          limit(100),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<ProposalDoc, 'id'>)}));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'proposals');
  }
}

export async function reviewProposal(
  proposal: ProposalDoc,
  decision: 'approved' | 'rejected',
  reviewNote: string,
  actor: {uid: string; name: string},
  existingSong: RawSong | null,
): Promise<SongOverride | null> {
  const ref = doc(db, 'proposals', proposal.id);
  try {
    await updateDoc(ref, {
      status: decision,
      reviewedBy: actor.uid,
      reviewedAt: serverTimestamp(),
      reviewNote: reviewNote.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `proposals/${proposal.id}`);
  }

  if (decision === 'approved' && (proposal.type === 'new' || proposal.type === 'edit')) {
    const targetId =
      proposal.songId || slugifySongId(proposal.proposedTitle, proposal.proposedPage);
    const categories = normalizeSongCategories({
      categories: proposal.proposedCategories,
      category: proposal.proposedCategory,
    });
    const nextSong: RawSong = {
      id: targetId,
      title: proposal.proposedTitle,
      authors: proposal.proposedAuthors,
      page: proposal.proposedPage,
      lines: proposal.proposedLines,
      categories,
      ...(categories.length > 0 ? {category: categories[0]} : {}),
      ...(proposal.proposedLanguage ? {language: proposal.proposedLanguage} : {}),
    };
    return saveOfficialSong(
      nextSong,
      existingSong,
      actor,
      proposal.type === 'new' ? 'create' : 'update',
      `Approvazione proposta di ${proposal.authorName}: ${proposal.proposedTitle}`,
    );
  }
  return null;
}

export async function deletePendingProposal(proposalId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'proposals', proposalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `proposals/${proposalId}`);
  }
}

export async function fetchRevisions(): Promise<RevisionDoc[]> {
  try {
    const q = query(collection(db, 'revisions'), orderBy('createdAt', 'desc'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<RevisionDoc, 'id'>)}));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'revisions');
  }
}

export async function publishRepertoireVersion(
  meta: {
    version: number;
    versionLabel: string;
    allowDirectCollaboratorPublish: boolean;
  },
  actorUid: string,
): Promise<RepertoireMeta> {
  const ref = doc(db, 'meta', 'repertoire');
  const payload = {
    version: Math.max(1, Math.min(100000, Math.round(meta.version))),
    versionLabel: meta.versionLabel.trim().slice(0, 60) || `v${meta.version}`,
    allowDirectCollaboratorPublish: Boolean(meta.allowDirectCollaboratorPublish),
    updatedAt: serverTimestamp(),
    updatedBy: actorUid,
  };
  try {
    await setDoc(ref, payload);
    return {
      version: payload.version,
      versionLabel: payload.versionLabel,
      allowDirectCollaboratorPublish: payload.allowDirectCollaboratorPublish,
      updatedBy: actorUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/repertoire');
  }
}

export async function createSharedSetlistLink(setlist: Setlist): Promise<string> {
  if (!setlist.items.length) {
    throw new Error('Aggiungi almeno un canto alla scaletta prima di condividerla.');
  }
  const shareId = makeRandomId('sc');
  const payload = {
    title: (setlist.title.trim() || 'Scaletta comunitaria').slice(0, 120),
    notes: (setlist.notes || '').trim().slice(0, 1000),
    items: setlist.items.slice(0, 50).map((item) => ({
      songId: item.songId,
      note: (item.note || '').trim().slice(0, 500),
      transpose: Math.max(-12, Math.min(12, Math.round(item.transpose || 0))),
    })),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'shared_setlists', shareId), payload);
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('scaletta', shareId);
    return url.toString();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `shared_setlists/${shareId}`);
  }
}

export async function fetchSharedSetlist(
  shareId: string,
): Promise<SharedSetlistPayload | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(shareId)) {
    return null;
  }
  try {
    const snap = await getDoc(doc(db, 'shared_setlists', shareId));
    if (!snap.exists()) return null;
    return snap.data() as SharedSetlistPayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `shared_setlists/${shareId}`);
  }
}
