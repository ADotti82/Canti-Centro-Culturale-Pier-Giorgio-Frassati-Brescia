import {
  browserPopupRedirectResolver,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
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
import {slugifySongId} from './songData';
import {loadCachedOverrides, saveCachedOverrides} from './storage';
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

export function formatGoogleAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as {code?: unknown}).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error || '');
  const lower = message.toLowerCase();

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Hai chiuso la finestra di accesso Google prima di completare il login. Riprova quando sei pronto.';
    case 'auth/cancelled-popup-request':
      return 'È già aperta una finestra di accesso Google. Completa quella oppure riprova tra qualche secondo.';
    case 'auth/popup-blocked':
      return 'Il browser ha bloccato la finestra popup di Google. Consenti i popup per questo sito oppure tocca «Apri in una nuova scheda» qui sotto.';
    case 'auth/unauthorized-domain':
      return `Il dominio «${typeof window !== 'undefined' ? window.location.hostname : ''}» non è autorizzato per l’accesso Google in Firebase. Apri l’app dall’indirizzo ufficiale oppure autorizza questo dominio nella console Firebase.`;
    case 'auth/operation-not-supported-in-this-environment':
      return 'Questo browser o riquadro incorporato blocca il popup di accesso Google. Tocca «Apri in una nuova scheda» qui sotto e riprova da lì.';
    case 'auth/network-request-failed':
      return 'Connessione Internet assente o instabile. Verifica la rete e riprova.';
    case 'auth/internal-error':
    case 'auth/bad-request':
      return 'Il browser non è riuscito a completare lo stato della finestra di accesso Google. Tocca «Apri in una nuova scheda» qui sotto e accedi da una scheda normale.';
    default:
      if (lower.includes('invalid') || lower.includes('missing initial state')) {
        return 'La finestra di accesso Google ha restituito uno stato non valido (succede spesso dentro finestre incorporate o se i cookie/storage sono bloccati). Apri l’Area Collaboratori in una nuova scheda del browser e riprova.';
      }
      return 'Accesso con Google non riuscito. Se stai usando una finestra incorporata o un browser interno (es. WhatsApp), apri il link in Chrome o Safari e riprova.';
  }
}

let inFlightGoogleSignIn: Promise<User> | null = null;

export async function signInWithGoogle(): Promise<User> {
  if (inFlightGoogleSignIn) {
    return inFlightGoogleSignIn;
  }
  inFlightGoogleSignIn = signInWithPopup(
    auth,
    googleProvider,
    browserPopupRedirectResolver,
  )
    .then((result) => result.user)
    .finally(() => {
      inFlightGoogleSignIn = null;
    });
  return inFlightGoogleSignIn;
}

export async function signOutAccount(): Promise<void> {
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

export async function fetchSongOverrides(): Promise<Record<string, SongOverride>> {
  try {
    const q = query(collection(db, 'songs'), limit(500));
    const snap = await getDocs(q);
    const map: Record<string, SongOverride> = {};
    for (const d of snap.docs) {
      const data = d.data() as SongOverride;
      map[d.id] = data;
    }
    saveCachedOverrides(map);
    return map;
  } catch {
    // Offline or unreachable: safely return cached overrides
    return loadCachedOverrides();
  }
}

export async function fetchRepertoireMeta(): Promise<RepertoireMeta> {
  const fallback: RepertoireMeta = {
    version: 1,
    versionLabel: '1.0 — Edizione comunitaria',
    allowDirectCollaboratorPublish: false,
  };
  try {
    const snap = await getDoc(doc(db, 'meta', 'repertoire'));
    if (!snap.exists()) return fallback;
    return snap.data() as RepertoireMeta;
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
