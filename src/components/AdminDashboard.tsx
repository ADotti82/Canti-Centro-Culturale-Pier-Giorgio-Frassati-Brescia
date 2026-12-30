import type {User} from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FilePlus2,
  History,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  RotateCcw,
  Search,
  Send,
  Share2,
  Shield,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  deletePendingProposal,
  fetchAllUsers,
  fetchProposals,
  fetchRevisions,
  formatGoogleAuthErrorDetails,
  getCollaboratorAreaUrl,
  isRunningInIframe,
  isStandalonePwa,
  publishRepertoireVersion,
  reviewProposal,
  saveOfficialSong,
  signInWithGoogle,
  signInWithGoogleRedirect,
  signOutAccount,
  softDeleteOfficialSong,
  submitProposal,
  updateUserRole,
  type FormattedAuthError,
} from '../lib/cloudService';
import {normalizeSongCategories} from '../lib/categories';
import {
  BASE_REPERTOIRE,
  buildExportRepertoireJson,
  classifyImportedSongs,
  formatLinesForEditor,
  normalizeText,
  parseChordProLikeEditor,
  parseImportedSongsJson,
  searchSongs,
  slugifySongId,
  type ClassifiedImportEntry,
  type ImportEntryKind,
} from '../lib/songData';
import type {
  EnrichedSong,
  ProposalDoc,
  ProposalType,
  RawSong,
  RepertoireMeta,
  RevisionDoc,
  SongOverride,
  UserProfile,
  UserRole,
} from '../lib/types';
import {CategoryMultiSelect} from './CategoryMultiSelect';

interface Props {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authLoading: boolean;
  redirectResolving?: boolean;
  initialAuthError?: FormattedAuthError | null;
  onClearInitialAuthError?: () => void;
  profileError?: string | null;
  onRetryProfile?: () => Promise<void>;
  songs: EnrichedSong[];
  meta: RepertoireMeta;
  initialProposalSong: EnrichedSong | null;
  onClearInitialProposalSong: () => void;
  onOverrideApplied: (override: SongOverride) => void;
  onOverridesBatchApplied?: (overrides: SongOverride[]) => void;
  onMetaUpdated: (meta: RepertoireMeta) => void;
}

type AdminSection = 'proposals' | 'songs' | 'users' | 'revisions';

export function AdminDashboard({
  firebaseUser,
  profile,
  authLoading,
  redirectResolving = false,
  initialAuthError = null,
  onClearInitialAuthError,
  profileError = null,
  onRetryProfile,
  songs,
  meta,
  initialProposalSong,
  onClearInitialProposalSong,
  onOverrideApplied,
  onOverridesBatchApplied,
  onMetaUpdated,
}: Props) {
  const isAdmin = profile?.role === 'admin';
  const isCollaborator = profile?.role === 'collaborator' || isAdmin;

  const [section, setSection] = useState<AdminSection>('proposals');
  const [proposals, setProposals] = useState<ProposalDoc[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [revisions, setRevisions] = useState<RevisionDoc[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [signingInMode, setSigningInMode] = useState<'popup' | 'redirect' | null>(null);
  const [authErrorDetails, setAuthErrorDetails] = useState<FormattedAuthError | null>(null);
  const [retryingProfile, setRetryingProfile] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const inIframe = useMemo(() => isRunningInIframe(), []);
  const standalonePwa = useMemo(() => isStandalonePwa(), []);
  const collaboratorUrl = useMemo(() => getCollaboratorAreaUrl(), []);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  // Proposal composer state
  const [showProposalForm, setShowProposalForm] = useState(Boolean(initialProposalSong));
  const [propType, setPropType] = useState<ProposalType>(initialProposalSong ? 'edit' : 'new');
  const [propSongId, setPropSongId] = useState(initialProposalSong?.id || '');
  const [propTitle, setPropTitle] = useState(initialProposalSong?.title || '');
  const [propAuthors, setPropAuthors] = useState(initialProposalSong?.authors.join(', ') || '');
  const [propPage, setPropPage] = useState(String(initialProposalSong?.page ?? ''));
  const [propCategories, setPropCategories] = useState<string[]>(
    initialProposalSong?.categories || [],
  );
  const [propLanguage, setPropLanguage] = useState(initialProposalSong?.language || '');
  const [propBody, setPropBody] = useState(
    initialProposalSong ? formatLinesForEditor(initialProposalSong.lines) : '',
  );
  const [propNote, setPropNote] = useState('');

  // Admin song editor state
  const [songQuery, setSongQuery] = useState('');
  const [editingSong, setEditingSong] = useState<RawSong | null>(null);
  const [isNewSong, setIsNewSong] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editAuthors, setEditAuthors] = useState('');
  const [editPage, setEditPage] = useState('0');
  const [editCategories, setEditCategories] = useState<string[]>([]);
  const [editLanguage, setEditLanguage] = useState('');
  const [editKey, setEditKey] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editTranslation, setEditTranslation] = useState('');
  const [editBody, setEditBody] = useState('');
  const [confirmDeleteSongId, setConfirmDeleteSongId] = useState<string | null>(null);

  // JSON import preview state (available to all collaborators & admins, no 30-song cap)
  const [pendingJsonImport, setPendingJsonImport] = useState<{
    fileName: string;
    totalParsed: number;
    items: ClassifiedImportEntry[];
    unchangedCount: number;
    counts: {new: number; edit: number; duplicate: number};
  } | null>(null);
  const [selectedImportKeys, setSelectedImportKeys] = useState<Set<string>>(() => new Set());
  const [importFilterKind, setImportFilterKind] = useState<'all' | ImportEntryKind>('all');
  const [importPreviewQuery, setImportPreviewQuery] = useState('');
  const [jsonImportNote, setJsonImportNote] = useState('');
  const [importingJson, setImportingJson] = useState(false);
  const [importProgress, setImportProgress] = useState<{current: number; total: number} | null>(
    null,
  );

  // Publish version state
  const [versionLabel, setVersionLabel] = useState(meta.versionLabel);
  const [allowDirectPublish, setAllowDirectPublish] = useState(meta.allowDirectCollaboratorPublish);
  const importInputRef = useRef<HTMLInputElement>(null);

  const canDirectPublish = isAdmin || meta.allowDirectCollaboratorPublish;
  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);

  const notify = (msg: string) => {
    setErrorMsg(null);
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  useEffect(() => {
    if (initialProposalSong) {
      setSection('proposals');
      setShowProposalForm(true);
      setPropType('edit');
      setPropSongId(initialProposalSong.id);
      setPropTitle(initialProposalSong.title);
      setPropAuthors(initialProposalSong.authors.join(', '));
      setPropPage(String(initialProposalSong.page));
      setPropCategories(initialProposalSong.categories || []);
      setPropLanguage(initialProposalSong.language || '');
      setPropBody(formatLinesForEditor(initialProposalSong.lines));
      setPropNote('');
      onClearInitialProposalSong();
    }
  }, [initialProposalSong, onClearInitialProposalSong]);

  useEffect(() => {
    setVersionLabel(meta.versionLabel);
    setAllowDirectPublish(meta.allowDirectCollaboratorPublish);
  }, [meta]);

  const loadDashboardData = useCallback(async () => {
    if (!firebaseUser || !profile || !isCollaborator) return;
    setLoadingData(true);
    setErrorMsg(null);
    try {
      const [propsList, revList] = await Promise.all([
        fetchProposals(firebaseUser.uid, isAdmin),
        fetchRevisions(),
      ]);
      setProposals(propsList);
      setRevisions(revList);
      if (isAdmin) {
        const userList = await fetchAllUsers();
        setUsers(userList);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore nel caricamento dati.');
    } finally {
      setLoadingData(false);
    }
  }, [firebaseUser, profile, isCollaborator, isAdmin]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const filteredSongs = useMemo(
    () => searchSongs(songs, songQuery).slice(0, 60),
    [songs, songQuery],
  );

  const pendingCount = proposals.filter((p) => p.status === 'pending').length;

  const handleSignIn = async () => {
    if (signingInMode) return;
    setErrorMsg(null);
    setAuthErrorDetails(null);
    onClearInitialAuthError?.();
    setSigningInMode('popup');
    try {
      const outcome = await signInWithGoogle();
      if (outcome.redirected) {
        setSigningInMode('redirect');
        return;
      }
      setSigningInMode(null);
    } catch (err) {
      setAuthErrorDetails(formatGoogleAuthErrorDetails(err));
      setSigningInMode(null);
    }
  };

  const handleSignInRedirect = async () => {
    if (signingInMode) return;
    setErrorMsg(null);
    setAuthErrorDetails(null);
    onClearInitialAuthError?.();
    setSigningInMode('redirect');
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setAuthErrorDetails(formatGoogleAuthErrorDetails(err));
      setSigningInMode(null);
    }
  };

  const handleRetryProfileClick = async () => {
    if (!onRetryProfile || retryingProfile) return;
    setRetryingProfile(true);
    try {
      await onRetryProfile();
    } finally {
      setRetryingProfile(false);
    }
  };

  const handleCopyCollaboratorLink = async () => {
    try {
      await navigator.clipboard.writeText(collaboratorUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2600);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = collaboratorUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2600);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handleShareCollaboratorLink = async () => {
    if (!canNativeShare) {
      await handleCopyCollaboratorLink();
      return;
    }
    try {
      await navigator.share({
        title: 'Il popolo canta — Area Collaboratori',
        text: 'Accedi all’Area Collaboratori del canzoniere Il popolo canta:',
        url: collaboratorUrl,
      });
    } catch {
      // User dismissed native share sheet
    }
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (!propTitle.trim()) {
      setErrorMsg('Inserisci il titolo del canto.');
      return;
    }
    try {
      await submitProposal(
        {
          type: propType,
          songId: propSongId,
          proposedTitle: propTitle.trim(),
          proposedAuthors: propAuthors
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
          proposedPage: Number(propPage) || 0,
          proposedLines: parseChordProLikeEditor(propBody),
          proposedCategory: propCategories[0] || undefined,
          proposedCategories: propCategories,
          proposedLanguage: propLanguage.trim() || undefined,
          note: propNote.trim(),
        },
        {uid: firebaseUser.uid, name: profile.displayName || profile.email},
      );
      setShowProposalForm(false);
      setPropNote('');
      notify('Proposta inviata con successo per la revisione.');
      await loadDashboardData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invio proposta non riuscito.');
    }
  };

  const handleReview = async (proposal: ProposalDoc, decision: 'approved' | 'rejected') => {
    if (!firebaseUser || !profile || !isAdmin) return;
    try {
      const existingSong = proposal.songId ? songMap.get(proposal.songId) || null : null;
      const applied = await reviewProposal(
        proposal,
        decision,
        decision === 'approved' ? 'Approvata e applicata al repertorio.' : 'Proposta rifiutata.',
        {uid: firebaseUser.uid, name: profile.displayName || profile.email},
        existingSong,
      );
      if (applied) {
        onOverrideApplied(applied);
      }
      notify(decision === 'approved' ? 'Proposta approvata e applicata.' : 'Proposta rifiutata.');
      await loadDashboardData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore nella revisione.');
    }
  };

  const openEditorForSong = (song: EnrichedSong | null) => {
    if (song) {
      setIsNewSong(false);
      setEditingSong(song);
      setEditTitle(song.title);
      setEditAuthors(song.authors.join(', '));
      setEditPage(String(song.page));
      setEditCategories(song.categories || []);
      setEditLanguage(song.language || '');
      setEditKey(song.key || '');
      setEditNotes(song.notes || '');
      setEditTranslation(song.translation || '');
      setEditBody(formatLinesForEditor(song.lines));
    } else {
      setIsNewSong(true);
      setEditingSong({id: '', title: '', authors: [], page: 0, lines: []});
      setEditTitle('');
      setEditAuthors('');
      setEditPage(String(Math.max(0, ...songs.map((s) => s.page)) + 1));
      setEditCategories([]);
      setEditLanguage('Italiano');
      setEditKey('');
      setEditNotes('');
      setEditTranslation('');
      setEditBody('RE SOL RE || Inserisci qui gli accordi separati da || dal testo\n');
    }
  };

  const handleSaveOfficialSong = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !editingSong) return;
    if (!editTitle.trim()) {
      setErrorMsg('Il titolo del canto è obbligatorio.');
      return;
    }

    const songId = isNewSong
      ? slugifySongId(editTitle.trim(), Number(editPage) || 0)
      : editingSong.id;

    const nextSong: RawSong = {
      id: songId,
      title: editTitle.trim(),
      authors: editAuthors
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      page: Math.max(0, Number(editPage) || 0),
      lines: parseChordProLikeEditor(editBody),
      categories: editCategories,
      ...(editCategories[0] ? {category: editCategories[0]} : {}),
      ...(editLanguage.trim() ? {language: editLanguage.trim()} : {}),
      ...(editKey.trim() ? {key: editKey.trim()} : {}),
      ...(editNotes.trim() ? {notes: editNotes.trim()} : {}),
      ...(editTranslation.trim() ? {translation: editTranslation.trim()} : {}),
    };

    try {
      const previous = isNewSong ? null : songMap.get(songId) || null;
      const saved = await saveOfficialSong(
        nextSong,
        previous,
        {uid: firebaseUser.uid, name: profile.displayName || profile.email},
        isNewSong ? 'create' : 'update',
        isNewSong ? `Nuovo canto aggiunto: ${nextSong.title}` : `Aggiornato canto: ${nextSong.title}`,
      );
      onOverrideApplied(saved);
      setEditingSong(null);
      notify(`Canto "${nextSong.title}" salvato nel repertorio ufficiale.`);
      await loadDashboardData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Salvataggio non riuscito.');
    }
  };

  const handleDeleteOfficialSong = async (song: EnrichedSong) => {
    if (!firebaseUser || !profile || !isAdmin) return;
    try {
      const deletedOverride = await softDeleteOfficialSong(song, {
        uid: firebaseUser.uid,
        name: profile.displayName || profile.email,
      });
      onOverrideApplied(deletedOverride);
      setConfirmDeleteSongId(null);
      notify(`Canto "${song.title}" rimosso dal repertorio (ripristinabile dalla cronologia).`);
      await loadDashboardData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Eliminazione non riuscita.');
    }
  };

  const handleRestoreRevision = async (rev: RevisionDoc) => {
    if (!firebaseUser || !profile || !isAdmin || !rev.previousSnapshot) return;
    try {
      const current = songMap.get(rev.songId) || null;
      const restored = await saveOfficialSong(
        rev.previousSnapshot,
        current,
        {uid: firebaseUser.uid, name: profile.displayName || profile.email},
        'restore',
        `Ripristino versione precedente di "${rev.songTitle}"`,
      );
      onOverrideApplied(restored);
      notify(`Ripristinata la versione precedente di "${rev.songTitle}".`);
      await loadDashboardData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ripristino non riuscito.');
    }
  };

  const handleRoleChange = async (targetUid: string, nextRole: UserRole) => {
    try {
      await updateUserRole(targetUid, nextRole);
      setUsers((prev) => prev.map((u) => (u.uid === targetUid ? {...u, role: nextRole} : u)));
      notify('Ruolo aggiornato con successo.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Aggiornamento ruolo non riuscito.');
    }
  };

  const handlePublishMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    try {
      const updated = await publishRepertoireVersion(
        {
          version: meta.version + 1,
          versionLabel: versionLabel.trim() || `v${meta.version + 1}`,
          allowDirectCollaboratorPublish: allowDirectPublish,
        },
        firebaseUser.uid,
      );
      onMetaUpdated(updated);
      notify(`Pubblicata nuova versione del repertorio: ${updated.versionLabel}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Pubblicazione non riuscita.');
    }
  };

  const handleExportBackup = () => {
    const exported = buildExportRepertoireJson(BASE_REPERTOIRE, songs);
    const blob = new Blob([JSON.stringify(exported, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_canti_comunita_v${meta.version}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Backup JSON scaricato.');
  };

  const handleDownloadJsonTemplate = () => {
    const sample = {
      songs: [
        {
          title: 'Titolo del nuovo canto',
          authors: ['Autore'],
          page: 0,
          categories: ['Ingresso', 'Tempo Ordinario'],
          language: 'Italiano',
          lines: [
            {chord: 'RE SOL LA', lyric: 'Prima riga di testo con gli accordi'},
            {chord: 'SI- SOL LA RE', lyric: 'Seconda riga di testo'},
          ],
        },
      ],
    };
    const blob = new Blob([JSON.stringify(sample, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modello_canti_il_popolo_canta.json';
    a.click();
    URL.revokeObjectURL(url);
    notify('Modello JSON di esempio scaricato.');
  };

  const handleImportSongsJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser || !profile || !isCollaborator) return;
    setErrorMsg(null);
    try {
      const parsedSongs = parseImportedSongsJson(await file.text());
      if (!parsedSongs.length) {
        throw new Error(
          'Nessun canto valido trovato nel file JSON. Verifica che contenga almeno il campo "title" e le righe "lines".',
        );
      }

      const classified = classifyImportedSongs(parsedSongs, songs);

      if (classified.items.length === 0) {
        setPendingJsonImport(null);
        setSelectedImportKeys(new Set());
        notify('Tutti i canti del file sono già allineati al repertorio attuale.');
        return;
      }

      // Prudent anti-duplicate default: pre-select only brand-new songs
      const defaultSelected = new Set(
        classified.items.filter((entry) => entry.kind === 'new').map((entry) => entry.key),
      );

      setPendingJsonImport({
        fileName: file.name,
        totalParsed: parsedSongs.length,
        items: classified.items,
        unchangedCount: classified.unchangedCount,
        counts: classified.counts,
      });
      setSelectedImportKeys(defaultSelected);
      setImportFilterKind('all');
      setImportPreviewQuery('');
      setImportProgress(null);
      setJsonImportNote(`Importato da file JSON: ${file.name}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File JSON non valido.');
    } finally {
      e.target.value = '';
    }
  };

  const toggleImportKindSelection = (kind: ImportEntryKind) => {
    if (!pendingJsonImport || importingJson) return;
    const keysOfKind = pendingJsonImport.items
      .filter((entry) => entry.kind === kind)
      .map((entry) => entry.key);
    if (keysOfKind.length === 0) return;

    setSelectedImportKeys((prev) => {
      const next = new Set(prev);
      const allSelected = keysOfKind.every((k) => next.has(k));
      if (allSelected) {
        for (const k of keysOfKind) next.delete(k);
      } else {
        for (const k of keysOfKind) next.add(k);
      }
      return next;
    });
  };

  const selectOnlyImportKind = (kind: ImportEntryKind) => {
    if (!pendingJsonImport || importingJson) return;
    setSelectedImportKeys(
      new Set(
        pendingJsonImport.items
          .filter((entry) => entry.kind === kind)
          .map((entry) => entry.key),
      ),
    );
  };

  const toggleSingleImportKey = (key: string) => {
    if (importingJson) return;
    setSelectedImportKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const selectedImportItems = useMemo(() => {
    if (!pendingJsonImport) return [];
    return pendingJsonImport.items.filter((entry) => selectedImportKeys.has(entry.key));
  }, [pendingJsonImport, selectedImportKeys]);

  const selectedImportCounts = useMemo(() => {
    const counts = {new: 0, edit: 0, duplicate: 0};
    for (const entry of selectedImportItems) {
      counts[entry.kind]++;
    }
    return counts;
  }, [selectedImportItems]);

  const visibleImportItems = useMemo(() => {
    if (!pendingJsonImport) return [];
    const normQuery = normalizeText(importPreviewQuery);
    return pendingJsonImport.items.filter((entry) => {
      if (importFilterKind !== 'all' && entry.kind !== importFilterKind) {
        return false;
      }
      if (!normQuery) return true;
      const cats = normalizeSongCategories(entry.song).join(' ');
      const haystack = normalizeText(
        `${entry.song.title} ${entry.song.authors.join(' ')} ${cats} ${entry.matchReason || ''}`,
      );
      return haystack.includes(normQuery);
    });
  }, [pendingJsonImport, importFilterKind, importPreviewQuery]);

  const handleConfirmJsonImport = async () => {
    if (
      !pendingJsonImport ||
      !firebaseUser ||
      !profile ||
      !isCollaborator ||
      importingJson ||
      selectedImportItems.length === 0
    ) {
      return;
    }
    setImportingJson(true);
    setErrorMsg(null);
    const total = selectedImportItems.length;
    setImportProgress({current: 0, total});
    const completedKeys = new Set<string>();
    const savedOverridesBatch: SongOverride[] = [];

    try {
      const actor = {uid: firebaseUser.uid, name: profile.displayName || profile.email};
      let processed = 0;

      if (canDirectPublish) {
        for (const entry of selectedImportItems) {
          const isUpdateExisting = entry.kind === 'edit' && entry.existing !== null;
          const saved = await saveOfficialSong(
            entry.song,
            isUpdateExisting ? entry.existing : null,
            actor,
            'import',
            `Importazione JSON (${pendingJsonImport.fileName}): ${entry.song.title}`,
          );
          savedOverridesBatch.push(saved);
          completedKeys.add(entry.key);
          processed++;
          setImportProgress({current: processed, total});
        }
        if (onOverridesBatchApplied) {
          onOverridesBatchApplied(savedOverridesBatch);
        } else {
          for (const saved of savedOverridesBatch) onOverrideApplied(saved);
        }
        notify(`Pubblicati o aggiornati ${processed} canti nel repertorio ufficiale.`);
      } else {
        const noteText =
          jsonImportNote.trim() || `Importato da file JSON: ${pendingJsonImport.fileName}`;
        for (const entry of selectedImportItems) {
          const isUpdateExisting = entry.kind === 'edit' && entry.existing !== null;
          const cats = normalizeSongCategories(entry.song);
          await submitProposal(
            {
              type: isUpdateExisting ? 'edit' : 'new',
              songId: isUpdateExisting && entry.existing ? entry.existing.id : '',
              proposedTitle: entry.song.title,
              proposedAuthors: entry.song.authors,
              proposedPage: entry.song.page,
              proposedLines: entry.song.lines,
              proposedCategory: cats[0] || undefined,
              proposedCategories: cats,
              proposedLanguage: entry.song.language,
              note: noteText,
            },
            actor,
          );
          completedKeys.add(entry.key);
          processed++;
          setImportProgress({current: processed, total});
        }
        notify(
          `Inviate ${processed} ${processed === 1 ? 'proposta' : 'proposte'} dal file JSON in attesa di approvazione.`,
        );
      }

      setPendingJsonImport(null);
      setSelectedImportKeys(new Set());
      setJsonImportNote('');
      setImportProgress(null);
      await loadDashboardData();
    } catch (err) {
      if (savedOverridesBatch.length > 0) {
        if (onOverridesBatchApplied) {
          onOverridesBatchApplied(savedOverridesBatch);
        } else {
          for (const saved of savedOverridesBatch) onOverrideApplied(saved);
        }
      }
      if (completedKeys.size > 0 && pendingJsonImport) {
        const remaining = pendingJsonImport.items.filter((entry) => !completedKeys.has(entry.key));
        const remainingCounts = {new: 0, edit: 0, duplicate: 0};
        for (const entry of remaining) remainingCounts[entry.kind]++;
        setPendingJsonImport({
          ...pendingJsonImport,
          items: remaining,
          counts: remainingCounts,
        });
        setSelectedImportKeys((prev) => {
          const next = new Set(prev);
          for (const k of completedKeys) next.delete(k);
          return next;
        });
        setErrorMsg(
          `Importazione interrotta dopo ${completedKeys.size} canti salvati: ${
            err instanceof Error ? err.message : 'errore di rete'
          }. I canti già salvati sono stati rimossi dall’elenco; puoi riprovare sui rimanenti.`,
        );
        await loadDashboardData();
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Errore durante l’importazione del file JSON.',
        );
      }
    } finally {
      setImportingJson(false);
      setImportProgress(null);
    }
  };

  // -------------------------------------------------------
  // Unauthenticated View
  // -------------------------------------------------------
  if (authLoading) {
    return (
      <div className="max-w-xl mx-auto py-6">
        <div className="rounded-3xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] p-10 text-center text-sm text-stone-500 dark:text-stone-400 flex flex-col items-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-teal-700 dark:text-teal-400" />
          <span>
            {redirectResolving
              ? 'Completamento accesso Google in corso…'
              : 'Verifica sessione in corso…'}
          </span>
        </div>
      </div>
    );
  }

  if (firebaseUser && !profile) {
    return (
      <div className="max-w-xl mx-auto py-6">
        <div className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-800 dark:text-teal-400">
              Account Google connesso
            </p>
            <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50">
              {firebaseUser.displayName || firebaseUser.email}
            </h1>
            {firebaseUser.email && (
              <p className="text-sm text-stone-500 dark:text-stone-400">{firebaseUser.email}</p>
            )}
          </div>

          <div
            role="alert"
            className="rounded-2xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-4 text-xs text-amber-950 dark:text-amber-200 leading-relaxed"
          >
            {profileError ||
              'Accesso Google effettuato, ma il caricamento del profilo collaboratore non è andato a buon fine. Riprova tra qualche secondo.'}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onRetryProfile && (
              <button
                type="button"
                disabled={retryingProfile}
                onClick={() => void handleRetryProfileClick()}
                className="min-h-[44px] px-5 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-65"
              >
                {retryingProfile ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RotateCcw className="w-4 h-4" />
                )}
                {retryingProfile ? 'Caricamento…' : 'Riprova caricamento profilo'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOutAccount()}
              className="min-h-[44px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Disconnetti
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    const activeAuthError = authErrorDetails || initialAuthError;
    return (
      <div className="max-w-xl mx-auto py-6 space-y-4">
        <div className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-6 sm:p-8 space-y-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-teal-800/10 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300 flex items-center justify-center mx-auto">
            <Shield className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50">
              Area Collaboratori e Amministrazione
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              La consultazione pubblica del canzoniere non richiede alcun accesso. Accedi con il tuo account Google solo se sei un collaboratore autorizzato o un amministratore della comunità.
            </p>
          </div>

          {inIframe && (
            <div className="rounded-2xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-4 text-left text-xs text-amber-950 dark:text-amber-200 leading-relaxed space-y-2">
              <p className="font-semibold">
                Stai visualizzando l’app dentro una finestra incorporata
              </p>
              <p>
                Per evitare errori o blocchi del popup di Google, apri prima l’Area Collaboratori in una nuova scheda del browser e accedi da lì.
              </p>
            </div>
          )}

          {!inIframe && standalonePwa && (
            <div className="rounded-2xl border border-teal-200/80 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/25 p-3.5 text-left text-xs text-teal-950 dark:text-teal-200 leading-relaxed">
              <strong>App installata (PWA):</strong> se la finestra popup di Google si chiude da sola su PC, l’app passerà automaticamente all’accesso nella stessa scheda, oppure puoi usare subito il pulsante <em>Accedi nella stessa scheda</em> qui sotto.
            </div>
          )}

          {activeAuthError && (
            <div
              role="alert"
              className="text-xs text-left text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200/80 dark:border-red-900/60 rounded-2xl p-4 leading-relaxed space-y-2.5"
            >
              <p>{activeAuthError.message}</p>
              <p className="font-mono text-[11px] text-red-900/80 dark:text-red-300/85 bg-red-100/70 dark:bg-red-950/50 rounded-lg px-2.5 py-1.5 break-all">
                Dettaglio tecnico: {activeAuthError.detail}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                {!inIframe && activeAuthError.suggestRedirect && (
                  <button
                    type="button"
                    disabled={Boolean(signingInMode)}
                    onClick={() => void handleSignInRedirect()}
                    className="inline-flex items-center gap-1.5 font-semibold text-red-900 dark:text-red-200 underline underline-offset-2 cursor-pointer disabled:opacity-60"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Prova accesso nella stessa scheda
                  </button>
                )}
                <a
                  href={collaboratorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-red-900 dark:text-red-200 underline underline-offset-2"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Apri l’Area Collaboratori nel browser
                </a>
              </div>
            </div>
          )}

          <div className="flex flex-col items-stretch justify-center gap-2.5 pt-1 max-w-sm mx-auto">
            {inIframe && (
              <a
                href={collaboratorUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-5 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-medium text-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                Apri in una nuova scheda
              </a>
            )}
            <button
              type="button"
              disabled={Boolean(signingInMode)}
              onClick={() => void handleSignIn()}
              className={`min-h-[48px] px-6 rounded-xl font-medium text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-65 ${
                inIframe
                  ? 'border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100'
                  : 'bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white'
              }`}
            >
              {signingInMode === 'popup' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              {signingInMode === 'popup'
                ? 'Accesso in corso…'
                : signingInMode === 'redirect'
                  ? 'Reindirizzamento a Google…'
                  : 'Accedi con Google'}
            </button>

            {!inIframe && (
              <button
                type="button"
                disabled={Boolean(signingInMode)}
                onClick={() => void handleSignInRedirect()}
                className="min-h-[44px] px-5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 font-medium text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-65"
              >
                {signingInMode === 'redirect' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LogIn className="w-3.5 h-3.5" />
                )}
                {signingInMode === 'redirect'
                  ? 'Apertura pagina Google…'
                  : 'Accedi nella stessa scheda (senza popup)'}
              </button>
            )}
          </div>
        </div>

        {/* Clean shareable collaborator link */}
        <div className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-800/10 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                Link diretto per i collaboratori
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                Condividi sempre questo link pulito (mai l’indirizzo della finestra popup di Google): apre subito la schermata di accesso nell’app.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50 dark:bg-[#0d1517] px-3.5 py-2.5 text-xs font-mono text-stone-700 dark:text-stone-300 break-all select-all">
            {collaboratorUrl}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCollaboratorLink()}
              className="min-h-[42px] px-4 rounded-xl bg-teal-800/10 dark:bg-teal-400/15 hover:bg-teal-800/15 dark:hover:bg-teal-400/20 text-teal-900 dark:text-teal-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Link copiato' : 'Copia link'}
            </button>
            {canNativeShare && (
              <button
                type="button"
                onClick={() => void handleShareCollaboratorLink()}
                className="min-h-[42px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                Condividi
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------
  // Authenticated Viewer (Not yet authorized)
  // -------------------------------------------------------
  if (!isCollaborator) {
    return (
      <div className="max-w-xl mx-auto py-6">
        <div className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Account connesso · Utente pubblico
              </p>
              <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-1">
                {profile.displayName}
              </h1>
              <p className="text-sm text-stone-500 dark:text-stone-400">{profile.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void signOutAccount()}
              className="min-h-[40px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Esci
            </button>
          </div>

          <div className="rounded-2xl bg-stone-50 dark:bg-[#0d1517] border border-stone-200/80 dark:border-stone-800 p-4 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
            Il tuo profilo è registrato in sola lettura. Per proporre nuovi canti o modifiche al repertorio ufficiale, chiedi a un amministratore della comunità di abilitare il ruolo <strong>Collaboratore</strong> per l’indirizzo <strong>{profile.email}</strong>.
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------
  // Authorized Collaborator / Admin Dashboard
  // -------------------------------------------------------
  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-800 dark:text-teal-400">
            {isAdmin ? 'Pannello Amministratore' : 'Area Collaboratore'}
          </p>
          <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-0.5">
            {profile.displayName}
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {profile.email} · {meta.versionLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void signOutAccount()}
          className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Disconnetti
        </button>
      </div>

      {/* KPI Strip (Admins) */}
      {isAdmin && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4">
            <p className="text-xs text-stone-500 dark:text-stone-400">Canti nel repertorio</p>
            <p className="text-2xl font-bold text-stone-900 dark:text-stone-50 tabular-nums mt-1">
              {songs.length}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4">
            <p className="text-xs text-stone-500 dark:text-stone-400">Proposte in attesa</p>
            <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
              {pendingCount}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4">
            <p className="text-xs text-stone-500 dark:text-stone-400">Collaboratori e admin</p>
            <p className="text-2xl font-bold text-teal-800 dark:text-teal-400 tabular-nums mt-1">
              {users.filter((u) => u.role === 'collaborator' || u.role === 'admin').length}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4">
            <p className="text-xs text-stone-500 dark:text-stone-400">Revisioni salvate</p>
            <p className="text-2xl font-bold text-stone-900 dark:text-stone-50 tabular-nums mt-1">
              {revisions.length}
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 px-4 py-3 text-xs font-medium text-teal-900 dark:text-teal-200 flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-800 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSection('proposals')}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            section === 'proposals'
              ? 'bg-teal-800 text-white dark:bg-teal-600'
              : 'border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-300'
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          Proposte ({proposals.length})
        </button>

        {(isAdmin || meta.allowDirectCollaboratorPublish) && (
          <button
            type="button"
            onClick={() => setSection('songs')}
            className={`min-h-[42px] px-4 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              section === 'songs'
                ? 'bg-teal-800 text-white dark:bg-teal-600'
                : 'border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-300'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            Gestione canti
          </button>
        )}

        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setSection('users')}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                section === 'users'
                  ? 'bg-teal-800 text-white dark:bg-teal-600'
                  : 'border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-300'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Collaboratori ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('revisions')}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                section === 'revisions'
                  ? 'bg-teal-800 text-white dark:bg-teal-600'
                  : 'border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-300'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Cronologia e versione
            </button>
          </>
        )}
      </div>

      {/* Shared hidden JSON file input for collaborators & admins */}
      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleImportSongsJson}
        className="hidden"
      />

      {/* JSON Import Preview Banner (visible across tabs once a file is chosen) */}
      {pendingJsonImport && (
        <div className="rounded-3xl border border-teal-300/80 dark:border-teal-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-800 dark:text-teal-400">
                Anteprima importazione JSON · {pendingJsonImport.fileName}
              </p>
              <h2 className="font-semibold text-base text-stone-900 dark:text-stone-100">
                {selectedImportItems.length} selezionati su {pendingJsonImport.items.length}{' '}
                {pendingJsonImport.items.length === 1 ? 'canto rilevato' : 'canti rilevati'}
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                {canDirectPublish
                  ? 'Pubblicazione diretta attiva: i canti selezionati verranno salvati subito nel repertorio ufficiale (con cronologia).'
                  : 'I canti selezionati verranno inviati come proposte in attesa di approvazione.'}
                {' '}Di default sono selezionati solo i <strong>Nuovi</strong> per evitare duplicati.
                {pendingJsonImport.unchangedCount > 0
                  ? ` ${pendingJsonImport.unchangedCount} canti identici già presenti sono stati esclusi automaticamente.`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              disabled={importingJson}
              onClick={() => {
                setPendingJsonImport(null);
                setSelectedImportKeys(new Set());
              }}
              aria-label="Chiudi anteprima JSON"
              className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Type-based Selection Controls */}
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/80 dark:bg-[#0d1517] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Seleziona per tipo da includere:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {pendingJsonImport.counts.new > 0 && (
                  <button
                    type="button"
                    disabled={importingJson}
                    onClick={() => selectOnlyImportKind('new')}
                    className="text-xs font-medium text-teal-800 dark:text-teal-300 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    Solo nuovi
                  </button>
                )}
                <button
                  type="button"
                  disabled={importingJson || selectedImportItems.length === 0}
                  onClick={() => setSelectedImportKeys(new Set())}
                  className="text-xs font-medium text-stone-500 dark:text-stone-400 hover:underline cursor-pointer disabled:opacity-50"
                >
                  Deseleziona tutto
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={importingJson || pendingJsonImport.counts.new === 0}
                onClick={() => toggleImportKindSelection('new')}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-45 ${
                  selectedImportCounts.new > 0
                    ? 'border-teal-500/80 bg-teal-50/90 dark:bg-teal-950/40 text-teal-950 dark:text-teal-100'
                    : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-300'
                }`}
              >
                <span className="font-semibold">Nuovi</span>
                <span className="tabular-nums font-medium">
                  {selectedImportCounts.new} / {pendingJsonImport.counts.new}
                </span>
              </button>

              <button
                type="button"
                disabled={importingJson || pendingJsonImport.counts.edit === 0}
                onClick={() => toggleImportKindSelection('edit')}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-45 ${
                  selectedImportCounts.edit > 0
                    ? 'border-amber-500/80 bg-amber-50/90 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100'
                    : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-300'
                }`}
              >
                <span className="font-semibold">Aggiornamenti</span>
                <span className="tabular-nums font-medium">
                  {selectedImportCounts.edit} / {pendingJsonImport.counts.edit}
                </span>
              </button>

              <button
                type="button"
                disabled={importingJson || pendingJsonImport.counts.duplicate === 0}
                onClick={() => toggleImportKindSelection('duplicate')}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-45 ${
                  selectedImportCounts.duplicate > 0
                    ? 'border-rose-500/80 bg-rose-50/90 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100'
                    : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-300'
                }`}
              >
                <span className="font-semibold">Possibili duplicati</span>
                <span className="tabular-nums font-medium">
                  {selectedImportCounts.duplicate} / {pendingJsonImport.counts.duplicate}
                </span>
              </button>
            </div>
          </div>

          {/* List View Filter + Search */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  {id: 'all', label: `Tutti (${pendingJsonImport.items.length})`},
                  {id: 'new', label: `Nuovi (${pendingJsonImport.counts.new})`},
                  {id: 'edit', label: `Aggiornamenti (${pendingJsonImport.counts.edit})`},
                  {id: 'duplicate', label: `Duplicati (${pendingJsonImport.counts.duplicate})`},
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setImportFilterKind(tab.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    importFilterKind === tab.id
                      ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                      : 'bg-stone-100 dark:bg-stone-800/80 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {pendingJsonImport.items.length > 6 && (
              <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={importPreviewQuery}
                  onChange={(e) => setImportPreviewQuery(e.target.value)}
                  placeholder="Filtra anteprima per titolo…"
                  className="w-full min-h-[36px] pl-8 pr-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-xs"
                />
              </div>
            )}
          </div>

          {/* Checklist of Classified Songs */}
          <div className="max-h-72 overflow-y-auto rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50 dark:bg-[#0d1517] divide-y divide-stone-200/60 dark:divide-stone-800">
            {visibleImportItems.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-stone-500 dark:text-stone-400">
                Nessun canto in questa vista filtro.
              </p>
            ) : (
              visibleImportItems.map((entry) => {
                const cats = normalizeSongCategories(entry.song);
                const checked = selectedImportKeys.has(entry.key);
                return (
                  <label
                    key={entry.key}
                    className={`px-3.5 py-2.5 flex items-start gap-3 text-xs transition-colors cursor-pointer ${
                      checked
                        ? 'bg-white dark:bg-[#131e21]'
                        : 'opacity-75 hover:opacity-100 hover:bg-stone-100/70 dark:hover:bg-stone-900/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={importingJson}
                      onChange={() => toggleSingleImportKey(entry.key)}
                      className="mt-0.5 h-4 w-4 rounded accent-teal-700 dark:accent-teal-500 shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                        {entry.song.title}
                      </p>
                      <p className="text-stone-500 dark:text-stone-400 truncate">
                        {entry.song.authors.length > 0
                          ? entry.song.authors.join(', ')
                          : 'Autore non indicato'}
                        {cats.length > 0 ? ` · ${cats.join(', ')}` : ''}
                      </p>
                      {entry.matchReason && (
                        <p
                          className={`text-[11px] leading-snug ${
                            entry.kind === 'duplicate'
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {entry.matchReason}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        entry.kind === 'new'
                          ? 'text-teal-700 dark:text-teal-400'
                          : entry.kind === 'edit'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {entry.kind === 'new'
                        ? 'Nuovo'
                        : entry.kind === 'edit'
                          ? 'Aggiornamento'
                          : 'Duplicato'}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          {!canDirectPublish && (
            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                Nota per l’amministratore (opzionale)
              </label>
              <input
                type="text"
                value={jsonImportNote}
                disabled={importingJson}
                onChange={(e) => setJsonImportNote(e.target.value)}
                maxLength={500}
                placeholder="Es. Nuovi canti estratti dal libretto PDF"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm disabled:opacity-60"
              />
            </div>
          )}

          {importProgress && (
            <div className="space-y-1.5" role="status" aria-live="polite">
              <div className="flex items-center justify-between text-xs text-stone-600 dark:text-stone-300">
                <span className="font-medium">
                  Elaborazione canto {importProgress.current} di {importProgress.total}…
                </span>
                <span className="tabular-nums font-semibold">
                  {Math.round((importProgress.current / Math.max(1, importProgress.total)) * 100)}%
                </span>
              </div>
              <progress
                value={importProgress.current}
                max={importProgress.total}
                className="w-full h-2 rounded-full overflow-hidden accent-teal-700 dark:accent-teal-500"
              />
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={importingJson}
              onClick={() => {
                setPendingJsonImport(null);
                setSelectedImportKeys(new Set());
              }}
              className="min-h-[42px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={importingJson || selectedImportItems.length === 0}
              onClick={() => void handleConfirmJsonImport()}
              className="min-h-[42px] px-5 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-55"
            >
              {importingJson ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {importingJson
                ? `Importazione (${importProgress?.current ?? 0}/${importProgress?.total ?? selectedImportItems.length})…`
                : selectedImportItems.length === 0
                  ? 'Seleziona almeno un canto'
                  : canDirectPublish
                    ? `Pubblica ${selectedImportItems.length} ${selectedImportItems.length === 1 ? 'canto' : 'canti'}`
                    : `Invia ${selectedImportItems.length} ${selectedImportItems.length === 1 ? 'proposta' : 'proposte'}`}
            </button>
          </div>
        </div>
      )}

      {/* SECTION 1: PROPOSALS */}
      {section === 'proposals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-sm text-stone-900 dark:text-stone-100">
              Proposte di inserimento, modifica o correzione
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                Carica JSON
              </button>
              <button
                type="button"
                onClick={handleDownloadJsonTemplate}
                className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Modello JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowProposalForm((v) => !v);
                  if (!showProposalForm) {
                    setPropType('new');
                    setPropSongId('');
                    setPropTitle('');
                    setPropAuthors('');
                    setPropPage('');
                    setPropCategories([]);
                    setPropLanguage('');
                    setPropBody('');
                    setPropNote('');
                  }
                }}
                className="min-h-[42px] px-4 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                {showProposalForm ? 'Chiudi modulo' : 'Nuova proposta'}
              </button>
            </div>
          </div>

          {showProposalForm && (
            <form
              onSubmit={handleSubmitProposal}
              className="rounded-3xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Tipo proposta
                  </label>
                  <select
                    value={propType}
                    onChange={(e) => setPropType(e.target.value as ProposalType)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  >
                    <option value="new">Nuovo canto</option>
                    <option value="edit">Modifica canto esistente</option>
                    <option value="error_report">Segnalazione errore</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Titolo del canto *
                  </label>
                  <input
                    type="text"
                    required
                    value={propTitle}
                    onChange={(e) => setPropTitle(e.target.value)}
                    maxLength={200}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Autori (separati da virgola)
                  </label>
                  <input
                    type="text"
                    value={propAuthors}
                    onChange={(e) => setPropAuthors(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Numero pagina
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={propPage}
                    onChange={(e) => setPropPage(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Lingua (opzionale)
                  </label>
                  <input
                    type="text"
                    value={propLanguage}
                    onChange={(e) => setPropLanguage(e.target.value)}
                    placeholder="Es. Italiano, Latino, Inglese"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
              </div>

              <CategoryMultiSelect
                selected={propCategories}
                onChange={setPropCategories}
                label="Categorie proposte (opzionali, multi-selezione)"
              />

              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Testo e accordi (formato riga: <code>ACCORDI || Testo della riga</code>)
                </label>
                <textarea
                  rows={8}
                  value={propBody}
                  onChange={(e) => setPropBody(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] font-chords text-xs leading-relaxed"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Note o descrizione dell’errore segnalato
                </label>
                <textarea
                  rows={2}
                  value={propNote}
                  onChange={(e) => setPropNote(e.target.value)}
                  placeholder="Spiega brevemente la modifica o l’errore rilevato..."
                  className="w-full p-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowProposalForm(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-medium cursor-pointer"
                >
                  Invia proposta
                </button>
              </div>
            </form>
          )}

          {loadingData ? (
            <p className="text-xs text-stone-500">Caricamento proposte...</p>
          ) : proposals.length === 0 ? (
            <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-8 text-center text-sm text-stone-500">
              Nessuna proposta presente.
            </div>
          ) : (
            <div className="space-y-3">
              {proposals.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        {p.type === 'new'
                          ? 'Nuovo canto'
                          : p.type === 'edit'
                            ? 'Modifica'
                            : 'Segnalazione errore'}{' '}
                        · {p.authorName} ·{' '}
                        <span
                          className={
                            p.status === 'approved'
                              ? 'text-teal-700 dark:text-teal-400 font-semibold'
                              : p.status === 'rejected'
                                ? 'text-red-700 dark:text-red-400 font-semibold'
                                : 'text-amber-700 dark:text-amber-400 font-semibold'
                          }
                        >
                          {p.status === 'approved'
                            ? 'Approvata'
                            : p.status === 'rejected'
                              ? 'Rifiutata'
                              : 'In attesa'}
                        </span>
                      </p>
                      <h3 className="font-semibold text-stone-900 dark:text-stone-100 mt-0.5">
                        {p.proposedTitle} {p.proposedPage > 0 ? `(p. ${p.proposedPage})` : ''}
                      </h3>
                      {(() => {
                        const pCats = normalizeSongCategories({
                          categories: p.proposedCategories,
                          category: p.proposedCategory,
                        });
                        return pCats.length > 0 ? (
                          <p className="text-xs text-teal-800 dark:text-teal-400 mt-0.5">
                            Categorie: {pCats.join(', ')}
                          </p>
                        ) : null;
                      })()}
                    </div>

                    <div className="flex items-center gap-2">
                      {isAdmin && p.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleReview(p, 'approved')}
                            className="min-h-[38px] px-3 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approva
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReview(p, 'rejected')}
                            className="min-h-[38px] px-3 rounded-xl border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Rifiuta
                          </button>
                        </>
                      )}
                      {p.status === 'pending' && p.authorUid === firebaseUser.uid && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deletePendingProposal(p.id);
                            notify('Proposta ritirata.');
                            await loadDashboardData();
                          }}
                          className="min-h-[38px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 cursor-pointer"
                        >
                          Ritira
                        </button>
                      )}
                    </div>
                  </div>
                  {p.note && (
                    <p className="text-xs text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-[#0d1517] rounded-xl p-3">
                      {p.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: OFFICIAL SONGS MANAGEMENT */}
      {section === 'songs' && (isAdmin || meta.allowDirectCollaboratorPublish) && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={songQuery}
                onChange={(e) => setSongQuery(e.target.value)}
                placeholder="Cerca canto da modificare..."
                className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openEditorForSong(null)}
                className="min-h-[42px] px-4 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                Nuovo canto
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Importa JSON
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Backup JSON
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
            {filteredSongs.map(({song}) => (
              <div
                key={song.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-stone-50/80 dark:hover:bg-stone-800/30"
              >
                <div className="min-w-0">
                  <p className="font-medium text-sm text-stone-900 dark:text-stone-100 truncate">
                    {song.title}
                  </p>
                  <p className="text-xs text-stone-500 tabular-nums truncate">
                    p. {song.page}
                    {song.authors.length > 0 ? ` · ${song.authors.join(', ')}` : ''}
                    {song.categories.length > 0 ? ` · ${song.categories.join(', ')}` : ''}
                    {song.isModified ? ' · modificato' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditorForSong(song)}
                    className="min-h-[38px] px-3 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    Modifica
                  </button>
                  {isAdmin && (
                    confirmDeleteSongId === song.id ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteOfficialSong(song)}
                        className="min-h-[38px] px-3 rounded-lg bg-red-700 text-white text-xs font-medium cursor-pointer"
                      >
                        Conferma
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSongId(song.id)}
                        aria-label={`Elimina ${song.title}`}
                        className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 3: USERS & ROLES (ADMIN ONLY) */}
      {section === 'users' && isAdmin && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-teal-800/10 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300 flex items-center justify-center shrink-0">
                  <Link2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                    Invita un collaboratore con il link diretto
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                    Invia questo link pulito ai collaboratori (non condividere mai il link temporaneo del popup Google). Dopo il loro primo accesso con Google compariranno nell’elenco qui sotto pronti da abilitare.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyCollaboratorLink()}
                  className="min-h-[40px] px-3.5 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? 'Link copiato' : 'Copia link'}
                </button>
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={() => void handleShareCollaboratorLink()}
                    className="min-h-[40px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Condividi
                  </button>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50 dark:bg-[#0d1517] px-3.5 py-2 text-xs font-mono text-stone-700 dark:text-stone-300 break-all select-all">
              {collaboratorUrl}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
            {users.map((u) => (
              <div
                key={u.uid}
                className="p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-medium text-sm text-stone-900 dark:text-stone-100">
                    {u.displayName}
                  </p>
                  <p className="text-xs text-stone-500">{u.email}</p>
                </div>
                <select
                  aria-label={`Ruolo di ${u.displayName}`}
                  disabled={u.uid === firebaseUser.uid}
                  value={u.role}
                  onChange={(e) => void handleRoleChange(u.uid, e.target.value as UserRole)}
                  className="min-h-[40px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-xs font-medium disabled:opacity-60 cursor-pointer"
                >
                  <option value="viewer">Utente pubblico (solo lettura)</option>
                  <option value="collaborator">Collaboratore</option>
                  <option value="admin">Amministratore</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 4: REVISIONS & PUBLISH VERSION (ADMIN ONLY) */}
      {section === 'revisions' && isAdmin && (
        <div className="space-y-6">
          <form
            onSubmit={handlePublishMeta}
            className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-4"
          >
            <h2 className="font-semibold text-sm text-stone-900 dark:text-stone-100">
              Pubblicazione versione repertorio e permessi collaboratori
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Etichetta nuova versione (attuale: v{meta.version})
                </label>
                <input
                  type="text"
                  value={versionLabel}
                  onChange={(e) => setVersionLabel(e.target.value)}
                  maxLength={60}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                />
              </div>
              <label className="flex items-center gap-3 pt-4 sm:pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowDirectPublish}
                  onChange={(e) => setAllowDirectPublish(e.target.checked)}
                  className="w-4 h-4 accent-teal-800"
                />
                <span className="text-xs text-stone-700 dark:text-stone-300">
                  Consenti ai collaboratori di salvare modifiche direttamente (senza approvazione preventiva)
                </span>
              </label>
            </div>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-medium cursor-pointer"
            >
              Pubblica versione v{meta.version + 1}
            </button>
          </form>

          <div className="space-y-2.5">
            <h2 className="font-semibold text-sm text-stone-900 dark:text-stone-100">
              Cronologia delle revisioni
            </h2>
            {revisions.length === 0 ? (
              <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-6 text-xs text-stone-500">
                Nessuna modifica ancora registrata nel database cloud.
              </div>
            ) : (
              <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
                {revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-stone-900 dark:text-stone-100">
                        {rev.summary}
                      </p>
                      <p className="text-xs text-stone-500">
                        {rev.actorName} · azione: {rev.action} · canto: {rev.songTitle}
                      </p>
                    </div>
                    {rev.previousSnapshot && (
                      <button
                        type="button"
                        onClick={() => void handleRestoreRevision(rev)}
                        className="min-h-[38px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Ripristina
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Official Song Editor Modal */}
      {editingSong && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Editor canto ufficiale"
        >
          <form
            onSubmit={handleSaveOfficialSong}
            className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131e21] border border-stone-200 dark:border-stone-800 overflow-hidden shadow-xl"
          >
            <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                {isNewSong ? 'Nuovo canto ufficiale' : `Modifica: ${editingSong.title}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditingSong(null)}
                aria-label="Chiudi editor"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Titolo *
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Pagina
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={editPage}
                    onChange={(e) => setEditPage(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Autori (separati da virgola)
                  </label>
                  <input
                    type="text"
                    value={editAuthors}
                    onChange={(e) => setEditAuthors(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Lingua
                  </label>
                  <input
                    type="text"
                    value={editLanguage}
                    onChange={(e) => setEditLanguage(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
              </div>

              <CategoryMultiSelect
                selected={editCategories}
                onChange={setEditCategories}
                label="Categorie liturgiche del canto (multi-selezione)"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Tonalità esplicita (opzionale)
                  </label>
                  <input
                    type="text"
                    value={editKey}
                    onChange={(e) => setEditKey(e.target.value)}
                    placeholder="Es. RE, SI-, SOL"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Note esecutive (opzionale)
                  </label>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Righe del canto (<code>ACCORDI || Testo</code> oppure solo testo)
                </label>
                <textarea
                  rows={10}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] font-chords text-xs leading-relaxed"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Traduzione (opzionale)
                </label>
                <textarea
                  rows={3}
                  value={editTranslation}
                  onChange={(e) => setEditTranslation(e.target.value)}
                  className="w-full p-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm"
                />
              </div>
            </div>

            <div className="px-5 py-4 border-t border-stone-100 dark:border-stone-800 flex justify-end gap-2 bg-stone-50/60 dark:bg-[#0d1517]/60">
              <button
                type="button"
                onClick={() => setEditingSong(null)}
                className="min-h-[44px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium cursor-pointer"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-medium cursor-pointer"
              >
                Salva nel repertorio
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
