import type {
  ActivePlaySession,
  AppManifest,
  CanvasStateSnapshot,
  CatalogCourseTemplate,
  CatalogKitTemplate,
  ChecklistItemView,
  ChildAcademicPlan,
  ChildActivityLogEntry,
  ChildGradeCuration,
  ChildProfile,
  CoinLedgerEntry,
  CompassAiConfig,
  DeskCloudSyncStatus,
  DeskFolder,
  DeviceControlsState,
  DictationState,
  GameProgressSummary,
  GamepadsState,
  GrokbotConfig,
  GrokbotMessage,
  GrokbotRemoteAgent,
  GrokbotSessionStatus,
  GrokbotThread,
  KidPracticeLedgerItem,
  KidPracticeQuotaStatus,
  MailContact,
  McpAuditEntry,
  McpCalloutId,
  PrintersStatus,
  QuarantinedMailItem,
  RecitalRecord,
  RewardRedemption,
  RewardStoreItem,
  SanitizedMailCard,
  ScheduleMutationDiff,
  ScreenTimeGrant,
  SkillPackManifest,
  StarterOerBlueprintSummary,
  SubjectCompassCuration,
  SystemPolicies,
  SystemTelemetry,
  TailscaleStatus,
  ThermalTelemetry,
  UnifiedWindowEntry,
  VerseRecord,
  VisualTheme,
  WorkSubmissionView,
  WorksheetAnswerKeyEntry,
  WorksheetAttemptSummary,
  WorksheetDocument,
  ShellWsEvent,
} from '@xploreos/shared';

export interface DemoVfsRecord {
  key: string;
  profileId: string;
  folder: DeskFolder;
  subpath: string;
  name: string;
  isDirectory: boolean;
  extension: '.DOC' | '.DECK' | '.PNG' | '.PDF' | 'DIR';
  mimeType: string;
  textContent?: string;
  binaryBase64?: string;
  previewImageUrl?: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  trashedFromFolder?: DeskFolder;
}

export interface DemoWorksheetRecord {
  doc: WorksheetDocument;
  answerKey: WorksheetAnswerKeyEntry[];
  attempts: WorksheetAttemptSummary[];
  vfsKey: string;
}

export interface DemoChildEconomyState {
  balance: number;
  dailyEarned: number;
  usedAwakeMinutes: number;
  extensionMinutes: number;
  grants: ScreenTimeGrant[];
  guideId: string;
  wallpaper: string;
  gradeBySubject: Record<string, 'K' | '1' | '2'>;
  unlockedSlugs: string[];
  ledger: CoinLedgerEntry[];
  checklist: ChecklistItemView[];
  mail: SanitizedMailCard[];
  grokbotThreads: GrokbotThread[];
  grokbotMessagesByThread: Record<string, GrokbotMessage[]>;
  activeThreadId: string;
  gameProgress: Record<string, GameProgressSummary>;
  curriculumPlan: ChildAcademicPlan;
  pendingProposal: ScheduleMutationDiff | null;
  activeGrades: ChildGradeCuration[];
  curationsByGrade: Record<string, SubjectCompassCuration[]>;
  practiceQuota: KidPracticeQuotaStatus;
  practiceLedger: KidPracticeLedgerItem[];
  recentMissedSkills: Array<{
    gradeBand: 'K' | '1' | '2' | '3' | '4';
    subject: 'math' | 'reading_ela' | 'writing' | 'science' | 'history_geo' | 'logic_coding';
    skillSlug: string;
    label: string;
  }>;
  activeSurface: 'desktop' | 'app' | 'game' | 'worksheet' | 'education_center' | 'profile_picker' | 'idle';
  activeAppSlug: string | null;
  activeAppTitle: string;
  activeDetail: string | null;
  activeWorksheetId: string | null;
  lastHeartbeatAt: string;
}

export interface DemoStoreState {
  version: number;
  seededAt: string;
  parentPin: string;
  mustChangePin: boolean;
  activeProfileId: string;
  simulatedTimeUp: boolean;
  profiles: ChildProfile[];
  childrenState: Record<string, DemoChildEconomyState>;
  apps: AppManifest[];
  contacts: MailContact[];
  quarantine: QuarantinedMailItem[];
  policies: SystemPolicies;
  deviceControls: DeviceControlsState;
  dictation: DictationState;
  frozenSession: ActivePlaySession | null;
  windows: UnifiedWindowEntry[];
  systemTelemetry: SystemTelemetry;
  thermal: ThermalTelemetry;
  tailscale: TailscaleStatus;
  gamepads: GamepadsState;
  printers: PrintersStatus;
  cloudSync: DeskCloudSyncStatus;
  grokbotConfig: GrokbotConfig;
  grokbotSession: GrokbotSessionStatus;
  grokbotAgents: GrokbotRemoteAgent[];
  aiConfig: CompassAiConfig;
  skillPack: SkillPackManifest;
  worksheets: Record<string, DemoWorksheetRecord>;
  starterOerCatalog: StarterOerBlueprintSummary[];
  curriculumCatalog: {
    kits: CatalogKitTemplate[];
    courses: CatalogCourseTemplate[];
  };
  rewardStore: {
    items: RewardStoreItem[];
    redemptions: RewardRedemption[];
  };
  workSubmissions: WorkSubmissionView[];
  verses: VerseRecord[];
  recitals: RecitalRecord[];
  mcpAudit: McpAuditEntry[];
  activityLog: ChildActivityLogEntry[];
  systemLogs: Array<{
    id: string;
    timestamp: string;
    level: string;
    source: string;
    message: string;
  }>;
  latestCanvasByProfile: Record<string, CanvasStateSnapshot>;
  generalRotationIndex: number;
}

export interface DemoCompassLine {
  number: number;
  id: string;
  context: string;
  plane: 'mcp:kid_tutor' | 'mcp:parent_store';
  mcpTool: string;
  kidCopy: string;
  parentCopy?: string;
  parentExplanation: string;
  suggestedReplies: string[];
  triggers: {
    appSlugs?: string[];
    keywords?: string[];
    intent?: string;
  };
}

export type DemoBusMessage =
  | { type: 'ws_event'; channel: 'kid' | 'admin' | 'all'; event: ShellWsEvent; ts: number }
  | { type: 'state_changed'; reason?: string; ts: number }
  | { type: 'callout_toggle'; enabled: boolean; ts: number }
  | { type: 'callout_focus'; calloutId: McpCalloutId | null; surface: 'kid' | 'parent' | 'all'; ts: number }
  | { type: 'callout_trigger'; calloutId: McpCalloutId; surface: 'kid' | 'parent'; ts: number }
  | { type: 'callout_spots'; surface: 'kid' | 'parent'; spotIds: McpCalloutId[]; ts: number }
  | { type: 'stage_theme'; visualTheme: VisualTheme; ts: number }
  | { type: 'stage_timeup'; active: boolean; ts: number }
  | { type: 'stage_reset'; ts: number }
  | { type: 'voice_chips_open'; open: boolean; ts: number };
