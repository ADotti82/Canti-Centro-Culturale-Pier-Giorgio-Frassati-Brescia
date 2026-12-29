export interface SongLine {
  chord: string;
  lyric: string;
}

export interface RawSong {
  id: string;
  title: string;
  authors: string[];
  page: number;
  lines: SongLine[];
  category?: string;
  categories?: string[];
  language?: string;
  key?: string;
  translation?: string;
  notes?: string;
}

export interface OcrCorrection {
  original: string;
  corrected: string;
  context: string;
  source: string | null;
}

export interface RepertoireFile {
  schemaVersion: number;
  source: string;
  block: string;
  pagesRange: string;
  language: string;
  ocrCorrections: OcrCorrection[];
  onlineDiscrepancies: unknown[];
  ocrWarnings: string[];
  songs: RawSong[];
}

export interface SongOverride extends RawSong {
  deleted: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface EnrichedSong extends RawSong {
  categories: string[];
  detectedKey: string | null;
  detectedLanguage: string;
  hasChords: boolean;
  translationStartIndex: number | null;
  explicitTranslation: string | null;
  warnings: string[];
  isModified: boolean;
  isCustom: boolean;
  searchNormalized: {
    title: string;
    authors: string;
    lyrics: string;
    pageStr: string;
    category: string;
  };
}

export type AccidentalPreference = 'auto' | 'sharp' | 'flat';
export type ThemeMode = 'light' | 'dark' | 'system';
export type LineSpacingMode = 'compact' | 'normal' | 'relaxed';

export interface DisplaySettings {
  showChords: boolean;
  showPage: boolean;
  showAuthor: boolean;
  showCategory: boolean;
  showLanguage: boolean;
  showKey: boolean;
  showTranslation: boolean;
  fontSize: number; // px, 14..28
  lineSpacing: LineSpacingMode;
  theme: ThemeMode;
  accidentalPreference: AccidentalPreference;
}

export interface SetlistItem {
  songId: string;
  note: string;
  transpose: number;
}

export interface Setlist {
  id: string;
  title: string;
  notes: string;
  items: SetlistItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SharedSetlistPayload {
  title: string;
  notes: string;
  items: SetlistItem[];
  createdAt?: unknown;
}

export type UserRole = 'viewer' | 'collaborator' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ProposalType = 'new' | 'edit' | 'error_report';
export type ProposalStatus = 'pending' | 'approved' | 'rejected';

export interface ProposalDoc {
  id: string;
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
  status: ProposalStatus;
  authorUid: string;
  authorName: string;
  reviewedBy?: string;
  reviewedAt?: unknown;
  reviewNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RevisionAction = 'create' | 'update' | 'delete' | 'restore' | 'import';

export interface RevisionDoc {
  id: string;
  songId: string;
  songTitle: string;
  action: RevisionAction;
  previousSnapshot?: RawSong | null;
  newSnapshot?: RawSong | null;
  actorUid: string;
  actorName: string;
  summary: string;
  createdAt?: unknown;
}

export interface RepertoireMeta {
  version: number;
  versionLabel: string;
  allowDirectCollaboratorPublish: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export type TunerNotation = 'it' | 'intl';
export type TunerMode = 'guitar' | 'chromatic';

export interface TunerSettings {
  notation: TunerNotation;
  mode: TunerMode;
  referenceA4: number;
  guitarTuningId: string;
}

export type AppTab = 'home' | 'repertoire' | 'setlists' | 'favorites' | 'tuner' | 'settings' | 'admin';
