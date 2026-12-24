// ============================================================================
// Branded ID types
// ============================================================================

export type TaskId = string & { readonly __brand: "TaskId" };
export type ProjectId = string & { readonly __brand: "ProjectId" };
export type ActorId = string & { readonly __brand: "ActorId" };
/** Native persistent Repo storage identity, not a peer ID or authenticated identity. */
export type DeviceId = string & { readonly __brand: "DeviceId" };

export interface Device {
  id: DeviceId;
  name: string;
  /** Advertised listening base endpoint; never enables or binds a listener. */
  endpoint?: string;
}

/** Retained removal prevents automatic upgrade initialization from reenrolling a device. */
export interface DeviceRegistryEntry extends Device {
  removed?: boolean;
}

export function createDeviceId(id: string): DeviceId {
  return id as DeviceId;
}
export type LabelId = string & { readonly __brand: "LabelId" };
export type NoteId = string & { readonly __brand: "NoteId" };
export type HabitId = string & { readonly __brand: "HabitId" };
export type RecurringId = string & { readonly __brand: "RecurringId" };
export type IntegrationBindingId = string & { readonly __brand: "IntegrationBindingId" };
export type CommentSyncProvenanceId = string & { readonly __brand: "CommentSyncProvenanceId" };

export function createTaskId(id: string): TaskId {
  return id as TaskId;
}

export function createProjectId(id: string): ProjectId {
  return id as ProjectId;
}

export function createActorId(id: string): ActorId {
  return id as ActorId;
}

export function createLabelId(id: string): LabelId {
  return id as LabelId;
}

export function createNoteId(id: string): NoteId {
  return id as NoteId;
}

export function createHabitId(id: string): HabitId {
  return id as HabitId;
}

export function createRecurringId(id: string): RecurringId {
  return id as RecurringId;
}

export function createIntegrationBindingId(id: string): IntegrationBindingId {
  return id as IntegrationBindingId;
}

export function createCommentSyncProvenanceId(id: string): CommentSyncProvenanceId {
  return id as CommentSyncProvenanceId;
}

// ============================================================================
// Enums and type guards
// ============================================================================

export const TASK_STATUSES = ["active", "inprogress", "waiting", "done", "canceled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export function isTaskStatus(value: string): value is TaskStatus {
  return (TASK_STATUSES as readonly string[]).includes(value);
}

export const TASK_PRIORITIES = ["low", "medium", "high"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export function isTaskPriority(value: string): value is TaskPriority {
  return (TASK_PRIORITIES as readonly string[]).includes(value);
}

export const PROJECT_STATUSES = ["active", "done", "canceled"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export function isProjectStatus(value: string): value is ProjectStatus {
  return (PROJECT_STATUSES as readonly string[]).includes(value);
}

export const SYNC_STRATEGIES = ["bidirectional", "pull", "push", "none"] as const;
export type SyncStrategy = (typeof SYNC_STRATEGIES)[number];

export function isSyncStrategy(value: string): value is SyncStrategy {
  return (SYNC_STRATEGIES as readonly string[]).includes(value);
}

export const INTEGRATION_BINDING_STATES = ["running", "idle", "blocked", "error"] as const;
export type IntegrationBindingState = (typeof INTEGRATION_BINDING_STATES)[number];

export function isIntegrationBindingState(value: string): value is IntegrationBindingState {
  return (INTEGRATION_BINDING_STATES as readonly string[]).includes(value);
}

// ============================================================================
// Result type
// ============================================================================

export type Result<T, E = ToduError> = { ok: true; value: T } | { ok: false; error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

// ============================================================================
// Error types
// ============================================================================

export type ToduError = NotFoundError | ValidationError | StorageError;

export interface NotFoundError {
  type: "not-found";
  entity: string;
  id: string;
}

export interface ValidationError {
  type: "validation";
  field: string;
  message: string;
}

export interface StorageError {
  type: "storage";
  message: string;
}

export function notFound(entity: string, id: string): NotFoundError {
  return { type: "not-found", entity, id };
}

export function validationError(field: string, message: string): ValidationError {
  return { type: "validation", field, message };
}

export function storageError(message: string): StorageError {
  return { type: "storage", message };
}

// ============================================================================
// Entity types
// ============================================================================

export interface Project {
  id: ProjectId;
  name: string;
  description?: string;
  status: ProjectStatus;
  priority: TaskPriority;
  authorizedAssigneeActorIds: ActorId[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectFilter {
  status?: ProjectStatus | ProjectStatus[];
  priority?: TaskPriority;
  search?: string;
}

// ============================================================================
// Actor entity — stored in catalog document
// ============================================================================

export interface Actor {
  id: ActorId;
  displayName: string;
  archived?: boolean;
}

export interface CreateActorInput {
  id: ActorId;
  displayName: string;
}

// ============================================================================
// Imported content approval + binding-scoped actor mapping metadata
// ============================================================================

export const CONTENT_APPROVAL_STATES = ["notRequired", "pendingApproval", "approved"] as const;
export type ContentApprovalState = (typeof CONTENT_APPROVAL_STATES)[number];

export function isContentApprovalState(value: string): value is ContentApprovalState {
  return (CONTENT_APPROVAL_STATES as readonly string[]).includes(value);
}

export interface ImportedContentApproval {
  state: ContentApprovalState;
  sourceBindingId?: IntegrationBindingId;
  sourceActorId?: ActorId;
  sourceFingerprint?: string;
  reviewedAt?: string;
  reviewedByActorId?: ActorId;
}

export interface IntegrationBindingActorMapping {
  actorId: ActorId;
  externalAccountId?: string;
  externalLogin?: string;
  displayName?: string;
  trusted?: boolean;
}

export interface IntegrationBindingOptions {
  actorMappings?: IntegrationBindingActorMapping[];
  [key: string]: unknown;
}

export interface CommentSyncProvenance {
  id: CommentSyncProvenanceId;
  bindingId: IntegrationBindingId;
  provider: string;
  targetKind: string;
  targetRef: string;
  localNoteId: NoteId;
  externalTaskId: string;
  externalCommentId: string;
  sourceUrl?: string;
  lastMirroredAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertCommentSyncProvenanceInput {
  bindingId: IntegrationBindingId;
  provider: string;
  targetKind: string;
  targetRef: string;
  localNoteId: NoteId;
  externalTaskId: string;
  externalCommentId: string;
  sourceUrl?: string;
  lastMirroredAt: string;
}

export interface CommentSyncProvenanceFilter {
  bindingId?: IntegrationBindingId;
  localNoteId?: NoteId;
  externalTaskId?: string;
  externalCommentId?: string;
}

// ============================================================================
// Integration binding entities — shared desired state for external integrations
// ============================================================================

export interface IntegrationBinding {
  id: IntegrationBindingId;
  provider: string;
  projectId: ProjectId;
  targetKind: string;
  targetRef: string;
  strategy: SyncStrategy;
  enabled: boolean;
  options?: IntegrationBindingOptions;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationBindingStatus {
  bindingId: IntegrationBindingId;
  state: IntegrationBindingState;
  authorityId: string | null;
  lastSuccessfulSyncAt: string | null;
  lastAttemptedSyncAt: string | null;
  lastErrorSummary: string | null;
  updatedAt: string;
}

// ============================================================================
// Task entity — metadata stored in TaskListDocument
// ============================================================================

export interface Task {
  id: TaskId;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  projectId: ProjectId;
  labels: string[];
  assigneeActorIds: ActorId[];
  /** @deprecated Compatibility field kept during actor-model rollout. */
  assignees: string[];
  dueDate?: string;
  scheduledDate?: string;
  externalId?: string;
  sourceUrl?: string;
  templateId?: string;
  createdAt: string;
  updatedAt: string;
}

/** Task with description loaded from TaskDetailDocument */
export interface TaskWithDetail extends Task {
  description?: string;
  descriptionApproval?: ImportedContentApproval;
}

// ============================================================================
// Label entity — stored in catalog document
// ============================================================================

export interface Label {
  id: LabelId;
  name: string;
  color?: string;
  createdAt: string;
}

// ============================================================================
// Note entity — stored in partitioned NotesDocument buckets
// ============================================================================

export const NOTE_ENTITY_TYPES = ["task", "project", "habit"] as const;
export type NoteEntityType = (typeof NOTE_ENTITY_TYPES)[number];

export function isNoteEntityType(value: string): value is NoteEntityType {
  return (NOTE_ENTITY_TYPES as readonly string[]).includes(value);
}

export interface Note {
  id: NoteId;
  content: string;
  /** @deprecated Compatibility field kept during actor-model rollout. */
  author: string;
  authorActorId?: ActorId;
  contentApproval?: ImportedContentApproval;
  entityType?: NoteEntityType;
  entityId?: string;
  tags: string[];
  createdAt: string;
  /** Content/authorship edit time; legacy notes fall back to creation time. */
  updatedAt: string;
}

// ============================================================================
// Input types
// ============================================================================

export interface CreateProjectInput {
  name: string;
  description?: string;
  priority?: TaskPriority;
  authorizedAssigneeActorIds?: ActorId[];
}

export interface UpdateProjectInput {
  name?: string;
  description?: string;
  status?: ProjectStatus;
  priority?: TaskPriority;
  authorizedAssigneeActorIds?: ActorId[];
}

export interface CreateIntegrationBindingInput {
  provider: string;
  projectId: ProjectId;
  targetKind: string;
  targetRef: string;
  strategy?: SyncStrategy;
  enabled?: boolean;
  options?: IntegrationBindingOptions;
}

export interface UpdateIntegrationBindingInput {
  provider?: string;
  projectId?: ProjectId;
  targetKind?: string;
  targetRef?: string;
  strategy?: SyncStrategy;
  enabled?: boolean;
  options?: IntegrationBindingOptions;
}

export interface IntegrationBindingFilter {
  provider?: string;
  projectId?: ProjectId;
  enabled?: boolean;
}

export interface UpdateIntegrationBindingStatusInput {
  state?: IntegrationBindingState;
  authorityId?: string | null;
  lastSuccessfulSyncAt?: string | null;
  lastAttemptedSyncAt?: string | null;
  lastErrorSummary?: string | null;
}

export interface CreateTaskInput {
  title: string;
  projectId: ProjectId;
  status?: TaskStatus;
  priority?: TaskPriority;
  description?: string;
  descriptionApproval?: ImportedContentApproval;
  labels?: string[];
  assigneeActorIds?: ActorId[];
  /** @deprecated Compatibility field kept during actor-model rollout. */
  assignees?: string[];
  dueDate?: string;
  scheduledDate?: string;
  externalId?: string;
  sourceUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpdateTaskInput {
  title?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  description?: string;
  descriptionApproval?: ImportedContentApproval;
  labels?: string[];
  assigneeActorIds?: ActorId[];
  /** @deprecated Compatibility field kept during actor-model rollout. */
  assignees?: string[];
  dueDate?: string;
  /** Pass null to clear the task’s schedule without changing its due date. */
  scheduledDate?: string | null;
  externalId?: string;
  sourceUrl?: string;
  updatedAt?: string;
}

export interface TaskFilter {
  status?: TaskStatus | TaskStatus[];
  priority?: TaskPriority;
  projectId?: ProjectId;
  label?: string;
  /** Search query matched against task title and indexed description text. */
  search?: string;
  createdFrom?: string;
  createdTo?: string;
  dueBefore?: string;
  dueAfter?: string;
  updatedFrom?: string;
  updatedTo?: string;
  overdue?: boolean;
  today?: boolean;
  timezone?: string;
}

export const TASK_SORT_FIELDS = ["priority", "dueDate", "createdAt", "updatedAt", "title"] as const;
export type TaskSortField = (typeof TASK_SORT_FIELDS)[number];

export function isTaskSortField(value: string): value is TaskSortField {
  return (TASK_SORT_FIELDS as readonly string[]).includes(value);
}

export interface TaskSortOptions {
  field: TaskSortField;
  direction: "asc" | "desc";
}

export interface CreateLabelInput {
  name: string;
  color?: string;
}

export interface UpdateLabelInput {
  name?: string;
  color?: string;
}

export interface CreateNoteInput {
  content: string;
  /** @deprecated Compatibility field kept during actor-model rollout. */
  author?: string;
  authorActorId?: ActorId;
  contentApproval?: ImportedContentApproval;
  entityType?: NoteEntityType;
  entityId?: string;
  tags?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface UpdateNoteInput {
  content?: string;
  tags?: string[];
  authorActorId?: ActorId;
  contentApproval?: ImportedContentApproval;
  updatedAt?: string;
}

export interface NoteFilter {
  entityType?: NoteEntityType;
  entityId?: string;
  tag?: string;
  author?: string;
  authorActorId?: ActorId;
  createdFrom?: string;
  createdTo?: string;
  journal?: boolean;
  timezone?: string;
}

export const APPROVAL_ITEM_KINDS = ["taskDescription", "noteContent"] as const;
export type ApprovalItemKind = (typeof APPROVAL_ITEM_KINDS)[number];

export function isApprovalItemKind(value: string): value is ApprovalItemKind {
  return (APPROVAL_ITEM_KINDS as readonly string[]).includes(value);
}

export interface ApprovalListFilter {
  kind?: ApprovalItemKind;
}

export interface ApprovalItem {
  kind: ApprovalItemKind;
  state: ContentApprovalState;
  taskId?: TaskId;
  noteId?: NoteId;
  projectId?: ProjectId;
  taskTitle?: string;
  entityType?: NoteEntityType;
  entityId?: string;
  contentPreview: string;
  sourceBindingId?: IntegrationBindingId;
  sourceActorId?: ActorId;
  sourceFingerprint?: string;
  reviewedAt?: string;
  reviewedByActorId?: ActorId;
}

// ============================================================================
// Status transitions
// ============================================================================

/**
 * Allowed status transitions. Key = from status, value = allowed targets.
 * "active" is the default starting status.
 */
export const ALLOWED_STATUS_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  active: ["inprogress", "waiting", "done", "canceled"],
  inprogress: ["active", "waiting", "done", "canceled"],
  waiting: ["active", "inprogress", "done", "canceled"],
  done: ["active"], // reopen
  canceled: ["active"], // reopen
};

export function isValidStatusTransition(from: TaskStatus, to: TaskStatus): boolean {
  if (from === to) return true;
  return ALLOWED_STATUS_TRANSITIONS[from].includes(to);
}

// ============================================================================
// RecurringTemplate entity — stored in catalog document
// ============================================================================

export const RECURRING_MISS_POLICIES = ["accumulate", "rollForward"] as const;
export type RecurringMissPolicy = (typeof RECURRING_MISS_POLICIES)[number];

export interface RecurringTemplate {
  id: RecurringId;
  title: string;
  description?: string;
  projectId: ProjectId;
  labels: string[];
  priority: TaskPriority;
  schedule: string;
  timezone: string;
  startDate: string;
  endDate?: string;
  nextDue: string;
  missPolicy?: RecurringMissPolicy;
  skippedDates: string[];
  paused: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// RecurringTemplate input types
// ============================================================================

export interface CreateRecurringInput {
  title: string;
  schedule: string;
  timezone: string;
  startDate: string;
  projectId: ProjectId;
  description?: string;
  labels?: string[];
  priority?: TaskPriority;
  endDate?: string;
  missPolicy?: RecurringMissPolicy;
}

export interface UpdateRecurringInput {
  title?: string;
  schedule?: string;
  timezone?: string;
  projectId?: ProjectId;
  description?: string;
  labels?: string[];
  priority?: TaskPriority;
  endDate?: string;
  missPolicy?: RecurringMissPolicy;
  paused?: boolean;
}

export interface RecurringFilter {
  paused?: boolean;
  projectId?: ProjectId;
  search?: string;
}

// ============================================================================
// Habit entity — stored in catalog document
// ============================================================================

export interface Habit {
  id: HabitId;
  title: string;
  description?: string;
  projectId: ProjectId;
  schedule: string;
  timezone: string;
  startDate: string;
  endDate?: string;
  nextDue: string;
  paused: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// Habit input types
// ============================================================================

export interface CreateHabitInput {
  title: string;
  projectId: ProjectId;
  schedule: string;
  timezone: string;
  startDate: string;
  description?: string;
  endDate?: string;
}

export interface UpdateHabitInput {
  projectId?: ProjectId;
  title?: string;
  schedule?: string;
  timezone?: string;
  description?: string;
  endDate?: string;
}

export interface HabitFilter {
  paused?: boolean;
  projectId?: ProjectId;
  search?: string;
  checkedToday?: boolean;
}

// ============================================================================
// Habit check-in types
// ============================================================================

export interface HabitEntry {
  date: string;
  completed: boolean;
  checkedAt?: string;
}

export interface HabitStreak {
  current: number;
  longest: number;
  completedToday: boolean;
  totalCheckins: number;
}

export interface HabitHistoryEntry {
  date: string;
  scheduled: boolean;
  completed: boolean;
}

// ============================================================================
// Schedule types (shared by recurring templates and habits)
// ============================================================================

/**
 * Schedule definition for recurring templates and habits.
 * Uses RRULE (RFC 5545) for recurrence patterns.
 */
export interface ScheduleDefinition {
  /** RRULE string (e.g., "FREQ=DAILY;INTERVAL=1", "FREQ=WEEKLY;BYDAY=MO,WE,FR") */
  rule: string;
  /** IANA timezone for date calculation (e.g., "America/Chicago") */
  timezone: string;
  /** Start date in YYYY-MM-DD format */
  startDate: string;
  /** Optional end date in YYYY-MM-DD format */
  endDate?: string;
}

/** Allowed RRULE frequencies (no sub-daily) */
export const ALLOWED_FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
export type AllowedFrequency = (typeof ALLOWED_FREQUENCIES)[number];

// ============================================================================
// Settings
// ============================================================================

export interface Settings {
  schemaVersion: number;
}
