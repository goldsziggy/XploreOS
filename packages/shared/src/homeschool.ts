import type { Subject } from './games.js';

export const CHECKLIST_KINDS = ['app_goal', 'turn_in', 'offline'] as const;
export type ChecklistKind = (typeof CHECKLIST_KINDS)[number];

export const CHECKLIST_STATUSES = [
  'open',
  'done',
  'awaiting_parent',
  'turned_in',
  'approved',
  'sent_back',
] as const;
export type ChecklistStatus = (typeof CHECKLIST_STATUSES)[number];

/** Positional ids in each guide pack's `lines.homeschool` array. */
export const HOMESCHOOL_LINE_IDS = [
  'homeschool-00',
  'homeschool-01',
  'homeschool-02',
  'homeschool-03',
  'homeschool-04',
  'homeschool-05',
  'homeschool-06',
] as const;
export type HomeschoolLineId = (typeof HOMESCHOOL_LINE_IDS)[number];

export const TURN_IN_TOOLS = ['story-writer', 'paint', 'postcard', 'xplore-preview'] as const;
export type TurnInTool = (typeof TURN_IN_TOOLS)[number];

export interface ChecklistItemDraft {
  id?: string;
  kind: ChecklistKind;
  title: string;
  subject: Subject;
  coins: number;
  appSlug?: string | null;
  skillId?: string | null;
  targetMinutes?: number | null;
  targetCount?: number | null;
  tool?: string | null;
  worksheetId?: string | null;
}

export interface ChecklistItemView extends ChecklistItemDraft {
  id: string;
  status: ChecklistStatus;
  progressMinutes: number;
  progressCount: number;
  coinsAwarded: number;
  parentNote: string | null;
  stickerId: string | null;
  submissionId: string | null;
}

export interface WorkSubmissionView {
  id: string;
  profileId: string;
  dayItemId: string | null;
  day: string;
  tool: string;
  title: string;
  subject: Subject | string;
  folder: string | null;
  filename: string | null;
  bodyText: string | null;
  status: 'pending' | 'approved' | 'sent_back';
  parentNote: string | null;
  stickerId: string | null;
  coinsAwarded: number;
  createdAt: string;
  decidedAt: string | null;
}

export interface GuideCue {
  lineId: HomeschoolLineId;
  itemId?: string;
  note?: string;
}

export interface SubjectRollup {
  subject: string;
  minutes: number;
  checklistItems: number;
  gameRounds: number;
  approvedWork: number;
}

export interface HomeschoolRecords {
  profileId: string;
  from: string;
  to: string;
  subjects: SubjectRollup[];
  approvedWork: WorkSubmissionView[];
  csv: string;
}
