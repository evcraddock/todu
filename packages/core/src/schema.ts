import type { BootstrapOwnerActor } from "./config.js";
import {
  type Actor,
  type ActorId,
  type CommentSyncProvenance,
  createActorId,
  type DeviceId,
  type DeviceRegistryEntry,
  type Habit,
  type HabitEntry,
  type HabitId,
  type ImportedContentApproval,
  type IntegrationBinding,
  type IntegrationBindingId,
  type IntegrationBindingStatus,
  type Label,
  type Note,
  type Project,
  type ProjectId,
  type RecurringTemplate,
  type Settings,
  type Task,
} from "./types.js";

// ============================================================================
// Automerge Document Schemas
// ============================================================================

/**
 * Catalog document (one per todu instance).
 * Contains all small/bounded data: projects, labels, habits, settings,
 * recurring templates, and shared integration binding metadata.
 */
export interface CatalogDocument {
  /** Independent per-quarter keys avoid a shared map initialization during offline upgrades. */
  [key: `weekPlan:${string}`]: import("./planning.js").WeekPlanInput | undefined;
  [key: `weekReview:${string}`]: import("./planning.js").WeekReviewReport | undefined;
  [key: `quarterPlan:${string}`]: import("./planning.js").QuarterPlanInput | undefined;
  [key: `quarterReview:${string}`]: import("./planning.js").QuarterReviewInput | undefined;

  /** Schema version for migration support */
  version: number;

  /** All projects */
  projects: Project[];

  /** All labels */
  labels: Label[];

  /** Catalog-wide actors used for assignment and authorship. */
  actors: Actor[];

  /** Root-level per-device keys avoid conflicting registry-map creation during offline upgrades. */
  [key: `device:${string}`]: DeviceRegistryEntry;

  /** Catalog owner actor, when established. */
  ownerActorId?: ActorId;

  /**
   * Map of projectId → Automerge document ID for that project's task list.
   * Populated when the first task is created in a project.
   */
  taskListDocIds: Record<string, string>;

  /** Legacy Automerge document ID for the old single notes document model */
  notesDocId?: string;

  /** Map of notes partition key → Automerge document ID */
  notesBucketDocIds: Record<string, string>;

  /** Legacy map of note ID → notes partition key retained for migration compatibility */
  noteBucketByNoteId: Record<string, string>;

  /** Internal scheduling metadata is not part of the public template. */
  recurringTemplates: (RecurringTemplate & {
    /** An older writer can change `nextDue` without updating this marker. */
    calendarNextDue?: string;
    /** Only schedules inherited from the old engine can have shifted task IDs. */
    legacyOccurrenceIds?: boolean;
    /** Moved or unscheduled occurrences retain their deterministic IDs, not their original dates. */
    [key: `skippedTask:${string}`]: true | undefined;
  })[];

  /** Automerge document ID for the shared integration binding registry */
  integrationRegistryDocId?: string;

  /** Map of integrationBindingId → Automerge document ID for that binding's status doc */
  integrationStatusDocIds: Record<string, string>;

  /** Automerge document ID for structured comment sync provenance records. */
  commentSyncProvenanceDocId?: string;

  /** Habit definitions */
  habits: Habit[];

  /** Map of habitId → Automerge document ID for that habit's log */
  habitLogDocIds: Record<string, string>;

  /** Application settings */
  settings: Settings;

  // Future slices will add:
  // systems: System[];
}

/**
 * Task list document (one per project).
 * Contains task metadata and lightweight search text only — no full descriptions or heavy content.
 * Each task is ~200 bytes plus a normalized description search excerpt, so searches can avoid loading every detail doc.
 */
export interface TaskListDocument {
  /** Project this task list belongs to */
  projectId: ProjectId;

  /** Task metadata entries */
  tasks: Task[];

  /**
   * Map of taskId → Automerge document ID for that task's detail doc.
   * Loaded on demand when task.get() is called.
   */
  detailDocIds: Record<string, string>;

  /**
   * Map of taskId → normalized description text for cheap title+description search.
   * Backfilled from detail docs when missing and maintained by task description writes.
   */
  descriptionSearchTextByTaskId: Record<string, string>;
}

/**
 * Task detail document (one per task).
 * Contains the description and any heavy content.
 * Loaded on demand, not during list operations.
 */
export interface TaskDetailDocument {
  /** The task this detail belongs to */
  taskId: string;

  /** Full task description (markdown) */
  description: string;

  /** Imported-content approval metadata for the description revision. */
  descriptionApproval?: ImportedContentApproval;
}

/** Stored notes may predate edit timestamps; the engine normalizes them on read. */
export type StoredNote = Omit<Note, "updatedAt"> & { updatedAt?: string };

/**
 * Notes document (partition bucket).
 * Each bucket stores a subset of notes to reduce write contention and history growth.
 */
export interface NotesDocument {
  /** Notes for this bucket */
  notes: StoredNote[];
}

/**
 * Integration registry document (one per dataset).
 * Stores all shared integration bindings.
 */
export interface IntegrationRegistryDocument {
  /** Shared integration bindings for this dataset */
  bindings: IntegrationBinding[];
}

/**
 * Integration binding status document (one per integration binding).
 * Stores synced operational status separately from desired state.
 */
export interface IntegrationBindingStatusDocument extends IntegrationBindingStatus {
  /** Which integration binding this status belongs to */
  bindingId: IntegrationBindingId;
}

/**
 * Comment sync provenance document (one per dataset).
 * Stores provider-owned linkage for synced comments independently from user-visible note tags.
 */
export interface CommentSyncProvenanceDocument {
  records: CommentSyncProvenance[];
}

/**
 * Habit log document (one per habit).
 * Contains check-in entries keyed by date for deterministic multi-device merging.
 */
export interface HabitLogDocument {
  /** Which habit this log belongs to */
  habitId: string;

  /** Check-in entries keyed by date (YYYY-MM-DD) */
  entries: Record<string, HabitEntry>;
}

// ============================================================================
// Schema version
// ============================================================================

export const SCHEMA_VERSION = 3;
export const DEFAULT_OWNER_ACTOR_ID = createActorId("actor-user");
export const DEFAULT_OWNER_ACTOR_DISPLAY_NAME = "user";
export const DEFAULT_OWNER_ACTOR: BootstrapOwnerActor = {
  id: DEFAULT_OWNER_ACTOR_ID,
  displayName: DEFAULT_OWNER_ACTOR_DISPLAY_NAME,
};

// ============================================================================
// Factory functions
// ============================================================================

export function createEmptyCatalog(
  ownerActor: BootstrapOwnerActor = DEFAULT_OWNER_ACTOR,
): CatalogDocument {
  return {
    version: SCHEMA_VERSION,
    projects: [],
    labels: [],
    actors: [{ id: ownerActor.id, displayName: ownerActor.displayName }],
    ownerActorId: ownerActor.id,
    taskListDocIds: {},
    notesBucketDocIds: {},
    noteBucketByNoteId: {},
    recurringTemplates: [],
    integrationStatusDocIds: {},
    habits: [],
    habitLogDocIds: {},
    settings: {
      schemaVersion: SCHEMA_VERSION,
    },
  };
}

export function deviceRegistryKey(id: DeviceId): `device:${string}` {
  return `device:${id}`;
}

/** Project the dataset roster; no merge or replication logic is required. */
export function getDeviceRegistryEntries(catalog: CatalogDocument): DeviceRegistryEntry[] {
  return Object.keys(catalog)
    .filter((key): key is `device:${string}` => key.startsWith("device:"))
    .map((key) => catalog[key]);
}

export function createTaskListDocument(projectId: ProjectId): TaskListDocument {
  return {
    projectId,
    tasks: [],
    detailDocIds: {},
    descriptionSearchTextByTaskId: {},
  };
}

export function createTaskDetailDocument(
  taskId: string,
  description: string,
  descriptionApproval?: ImportedContentApproval,
): TaskDetailDocument {
  return {
    taskId,
    description,
    ...(descriptionApproval !== undefined ? { descriptionApproval } : {}),
  };
}

export function createNotesDocument(): NotesDocument {
  return {
    notes: [],
  };
}

export function createIntegrationRegistryDocument(): IntegrationRegistryDocument {
  return {
    bindings: [],
  };
}

export function createCommentSyncProvenanceDocument(): CommentSyncProvenanceDocument {
  return {
    records: [],
  };
}

export function createIntegrationBindingStatusDocument(
  bindingId: IntegrationBindingId,
  updatedAt: string,
): IntegrationBindingStatusDocument {
  return {
    bindingId,
    state: "idle",
    authorityId: null,
    lastSuccessfulSyncAt: null,
    lastAttemptedSyncAt: null,
    lastErrorSummary: null,
    updatedAt,
  };
}

export function createHabitLogDocument(habitId: HabitId): HabitLogDocument {
  return {
    habitId,
    entries: {},
  };
}
