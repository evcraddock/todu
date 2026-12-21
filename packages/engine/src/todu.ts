import type {
  Actor,
  ActorId,
  ApprovalItem,
  ApprovalListFilter,
  BootstrapOwnerActor,
  CommentSyncProvenance,
  CommentSyncProvenanceFilter,
  CreateActorInput,
  CreateHabitInput,
  CreateIntegrationBindingInput,
  CreateLabelInput,
  CreateNoteInput,
  CreateProjectInput,
  CreateRecurringInput,
  CreateTaskInput,
  Device,
  DeviceId,
  Habit,
  HabitEntry,
  HabitFilter,
  HabitHistoryEntry,
  HabitId,
  HabitStreak,
  IntegrationBinding,
  IntegrationBindingFilter,
  IntegrationBindingId,
  IntegrationBindingStatus,
  Label,
  LabelId,
  Note,
  NoteFilter,
  NoteId,
  Project,
  ProjectFilter,
  ProjectId,
  RecurringFilter,
  RecurringId,
  RecurringTemplate,
  RemoteSyncConfig,
  RemoteSyncSettings,
  Result,
  SyncListenerConfig,
  SyncLocalTaskObservation,
  Task,
  TaskFilter,
  TaskId,
  TaskSortOptions,
  TaskWithDetail,
  ToduError,
  UpdateHabitInput,
  UpdateIntegrationBindingInput,
  UpdateIntegrationBindingStatusInput,
  UpdateLabelInput,
  UpdateNoteInput,
  UpdateProjectInput,
  UpdateRecurringInput,
  UpdateTaskInput,
  UpsertCommentSyncProvenanceInput,
} from "@todu/core";
import type { EnrollmentSource } from "./enrollment-peer.js";
import type { UpcomingOccurrence } from "./recurring.js";
import type { Storage } from "./storage.js";
import type { SyncContentRecoveryStore } from "./sync-content-recovery.js";

// ============================================================================
// Config
// ============================================================================

export interface ToduConfig {
  /** Path to data storage directory */
  storagePath: string;

  /** Start a local WebSocket sync server (used by Electron) */
  syncServer?: boolean;

  /** Port for sync server/client (default: 24377) */
  syncPort?: number;

  /** Validated engine-owned join storage; bypasses normal catalog bootstrap. */
  joinedStorage?: Storage;
  /** Explicit approved source, independent of configured-server settings. */
  enrollmentSource?: EnrollmentSource;
  /** Machine-local enrollment HTTP handler; no general remote RPC is exposed. */
  enrollmentHttpHandler?: (
    request: import("node:http").IncomingMessage,
    response: import("node:http").ServerResponse,
  ) => Promise<boolean>;

  /** Explicit machine-local LAN listener; disabled unless enabled with a bind address. */
  syncListener?: SyncListenerConfig;
  /** Host-owned roster connections; thin clients and standalone SDK instances opt out. */
  registeredPeerConnections?: boolean;

  /** Try to connect to a running sync server (used by CLI) */
  syncClient?: boolean;

  /** Optional owner actor bootstrap used for fresh catalogs and pre-actor migration. */
  bootstrapOwnerActor?: BootstrapOwnerActor;

  /**
   * Startup template processing policy.
   *
   * Processing is disabled by default. Hosts that own automation policy
   * (for example daemon runtime) opt in explicitly.
   */
  startupTemplateProcessing?: {
    /** Run registered processors during startup when true. */
    enabled?: boolean;
    /** Optional generic exclusions controlled by the host. */
    excludeTypes?: string[];
  };

  /**
   * Remote multi-device sync configuration.
   * When provided, connects a second WebSocketClientAdapter to the remote server.
   * Used by Electron and daemon-backed CLI clients.
   *
   * IMPORTANT: Never use wss://sync.todu.sh in development or tests.
   * Use ws://localhost:3030 via `make dev`.
   */
  remoteSync?: RemoteSyncConfig;
  /** Local server intent, including a disabled destination retained for later enablement. */
  remoteSyncSettings?: RemoteSyncSettings;

  /**
   * Remote sync watchdog polling interval in milliseconds.
   *
   * Defaults to 30 seconds when remote sync is configured.
   */
  remoteSyncWatchdogIntervalMs?: number;

  /**
   * Remote sync watchdog reachability timeout in milliseconds.
   *
   * Defaults to 200 milliseconds.
   */
  remoteSyncAvailabilityTimeoutMs?: number;

  /**
   * Optional host logger for remote sync lifecycle events.
   */
  syncLogger?: {
    debug(message: string, context?: Record<string, unknown>): void;
    info(message: string, context?: Record<string, unknown>): void;
    warn(message: string, context?: Record<string, unknown>): void;
  };
}

// ============================================================================
// SDK Interface — namespace stubs
// Each vertical slice will implement its namespace.
// ============================================================================

export interface DeviceNamespace {
  localId(): Promise<Result<DeviceId>>;
  list(): Promise<Result<Device[]>>;
  rename(id: DeviceId, name: string): Promise<Result<Device>>;
  setEndpoint(id: DeviceId, endpoint: string | null): Promise<Result<Device>>;
  remove(id: DeviceId): Promise<Result<void>>;
}

export interface ActorNamespace {
  list(): Promise<Result<Actor[]>>;
  create(input: CreateActorInput): Promise<Result<Actor>>;
  getOwner(): Promise<Result<Actor>>;
  setOwner(id: ActorId): Promise<Result<Actor>>;
  rename(id: ActorId, displayName: string): Promise<Result<Actor>>;
  archive(id: ActorId): Promise<Result<Actor>>;
  unarchive(id: ActorId): Promise<Result<Actor>>;
}

export interface ProjectNamespace {
  create(input: CreateProjectInput): Promise<Result<Project>>;
  list(filter?: ProjectFilter): Promise<Result<Project[]>>;
  get(id: ProjectId): Promise<Result<Project>>;
  update(id: ProjectId, input: UpdateProjectInput): Promise<Result<Project>>;
  addAuthorizedActors(id: ProjectId, actorIds: ActorId[]): Promise<Result<Project>>;
  removeAuthorizedActors(id: ProjectId, actorIds: ActorId[]): Promise<Result<Project>>;
  setAuthorizedActors(id: ProjectId, actorIds: ActorId[]): Promise<Result<Project>>;
  delete(id: ProjectId): Promise<Result<void>>;
}

export interface TaskNamespace {
  create(input: CreateTaskInput): Promise<Result<TaskWithDetail>>;
  list(filter?: TaskFilter, sort?: TaskSortOptions): Promise<Result<Task[]>>;
  get(id: TaskId): Promise<Result<TaskWithDetail>>;
  update(id: TaskId, input: UpdateTaskInput): Promise<Result<TaskWithDetail>>;
  delete(id: TaskId): Promise<Result<void>>;
  move(id: TaskId, projectId: ProjectId): Promise<Result<TaskWithDetail>>;
  search(query: string): Promise<Result<Task[]>>;
}

export interface LabelNamespace {
  create(input: CreateLabelInput): Promise<Result<Label>>;
  list(): Promise<Result<Label[]>>;
  update(id: LabelId, input: UpdateLabelInput): Promise<Result<Label>>;
  delete(id: LabelId): Promise<Result<void>>;
}

export interface IntegrationNamespace {
  create(input: CreateIntegrationBindingInput): Promise<Result<IntegrationBinding>>;
  list(filter?: IntegrationBindingFilter): Promise<Result<IntegrationBinding[]>>;
  get(id: IntegrationBindingId): Promise<Result<IntegrationBinding>>;
  update(
    id: IntegrationBindingId,
    input: UpdateIntegrationBindingInput,
  ): Promise<Result<IntegrationBinding>>;
  delete(id: IntegrationBindingId): Promise<Result<void>>;
  getStatus(id: IntegrationBindingId): Promise<Result<IntegrationBindingStatus>>;
  updateStatus(
    id: IntegrationBindingId,
    input: UpdateIntegrationBindingStatusInput,
  ): Promise<Result<IntegrationBindingStatus>>;
}

export interface NoteNamespace {
  create(input: CreateNoteInput): Promise<Result<Note>>;
  list(filter?: NoteFilter): Promise<Result<Note[]>>;
  get(id: NoteId): Promise<Result<Note>>;
  update(id: NoteId, input: UpdateNoteInput): Promise<Result<Note>>;
  delete(id: NoteId): Promise<Result<void>>;
}

export interface ApprovalNamespace {
  list(filter?: ApprovalListFilter): Promise<Result<ApprovalItem[]>>;
  approveTaskDescription(taskId: TaskId): Promise<Result<ApprovalItem>>;
  approveNoteContent(noteId: NoteId): Promise<Result<ApprovalItem>>;
}

export interface RecurringNamespace {
  create(input: CreateRecurringInput): Promise<Result<RecurringTemplate>>;
  list(filter?: RecurringFilter): Promise<Result<RecurringTemplate[]>>;
  get(id: RecurringId): Promise<Result<RecurringTemplate>>;
  update(id: RecurringId, input: UpdateRecurringInput): Promise<Result<RecurringTemplate>>;
  delete(id: RecurringId): Promise<Result<void>>;
  pause(id: RecurringId): Promise<Result<RecurringTemplate>>;
  resume(id: RecurringId): Promise<Result<RecurringTemplate>>;
  upcoming(options?: {
    templateId?: RecurringId;
    days?: number;
  }): Promise<Result<UpcomingOccurrence[]>>;
  generate(templateId: RecurringId, date: string): Promise<Result<Task>>;
  process(): Promise<Result<Task[]>>;
}

export interface HabitNamespace {
  create(input: CreateHabitInput): Promise<Result<Habit>>;
  list(filter?: HabitFilter): Promise<Result<Habit[]>>;
  get(id: HabitId): Promise<Result<Habit>>;
  update(id: HabitId, input: UpdateHabitInput): Promise<Result<Habit>>;
  delete(id: HabitId): Promise<Result<void>>;
  pause(id: HabitId): Promise<Result<Habit>>;
  resume(id: HabitId): Promise<Result<Habit>>;
  check(id: HabitId): Promise<Result<HabitEntry>>;
  uncheck(id: HabitId): Promise<Result<void>>;
  streak(id: HabitId): Promise<Result<HabitStreak>>;
  history(id: HabitId, days?: number): Promise<Result<HabitHistoryEntry[]>>;
}

// ============================================================================
// Sync status types
// ============================================================================

/** How this instance coordinates with other local processes. */
export type LocalSyncMode = "standalone" | "ephemeral-client" | "sync-server";

/** Remote multi-device sync connection state. */
export type RemoteSyncState = "disconnected" | "connected" | "syncing";

export interface SyncListenerStatus {
  state: "disabled" | "listening" | "error";
  bind?: string;
  port?: number;
  syncPath?: string;
  error?: string;
  /** Publication is metadata, not proof of remote connection or synchronization. */
  publication?: import("./listener-publication.js").ListenerPublicationStatus;
}

export interface SyncStatus {
  /** Incoming LAN replication, independent of the configured remote server. */
  listener: SyncListenerStatus;
  /** Local coordination mode with other processes on this machine. */
  local: {
    mode: LocalSyncMode;
  };
  /** Multi-device replication state (phase 3 — currently always disconnected). */
  remote: {
    state: RemoteSyncState;
    /** Sync server URL if configured. */
    server?: string;
    /** ISO timestamp of last successful sync. */
    lastSync?: string;
  };
}

export interface ConfiguredServerStatus extends RemoteSyncSettings {
  running: boolean;
  state: RemoteSyncState;
}

export interface SyncNamespace {
  serverStatus(): ConfiguredServerStatus;
  configureServer(input: unknown): Promise<Result<ConfiguredServerStatus>>;
  /** Explicitly refresh peer targets; completion is not proof of synchronization. */
  reloadPeers(): Promise<Result<import("./peer-connections.js").PeerReloadReport>>;
  /** Start remote multi-device sync connection. */
  start(): Promise<void>;
  /** Stop remote multi-device sync connection. */
  stop(): Promise<void>;
  /** Get current sync status (local mode + remote state). */
  status(): SyncStatus;
  /**
   * Register a callback for remote sync state changes.
   * Fires when the remote connection transitions between
   * connected/disconnected. Returns a cleanup function.
   */
  onStatusChange(callback: (status: SyncStatus) => void): () => void;
  /**
   * Get the catalog document ID for this instance.
   * Used as a join code so other devices can sync with this one.
   */
  getCatalogId(): string;
}

export interface ConfigNamespace {
  get(): ToduConfig;
}

export interface Todu {
  planning: import("./planning.js").PlanningNamespace;
  device: DeviceNamespace;
  actor: ActorNamespace;
  project: ProjectNamespace;
  task: TaskNamespace;
  label: LabelNamespace;
  integration: IntegrationNamespace;
  note: NoteNamespace;
  approval: ApprovalNamespace;
  recurring: RecurringNamespace;
  habit: HabitNamespace;
  sync: SyncNamespace;
  config: ConfigNamespace;

  /**
   * Register a callback to be notified when data changes.
   * Returns a cleanup function to unsubscribe.
   */
  onChange(callback: () => void): () => void;

  close(): Promise<void>;
}

export interface SyncRuntimeActorTools {
  list(): Promise<Result<Actor[]>>;
  getOwnerActorId(): Promise<Result<ActorId | undefined>>;
  ensure(input: { id: ActorId; displayName: string }): Promise<Result<Actor>>;
}

export interface SyncRuntimeCommentProvenanceTools {
  list(filter?: CommentSyncProvenanceFilter): Promise<Result<CommentSyncProvenance[]>>;
  upsert(input: UpsertCommentSyncProvenanceInput): Promise<Result<CommentSyncProvenance>>;
  deleteForNote(noteId: NoteId): Promise<Result<void>>;
}

export interface SyncRuntimeNoteTools {
  /** Create or recover an imported note by stable binding-scoped identity. */
  createWithId(id: NoteId, input: CreateNoteInput): Promise<Result<Note>>;
}

export interface SyncRuntimeTaskTools {
  /** Bootstrap only if canonical identity is still absent at the mutation boundary. */
  createIfUnlinked(params: {
    input: CreateTaskInput;
    validateContext: () => Result<void>;
  }): Promise<Result<TaskWithDetail>>;
  /** Check the complete observed task at the mutation boundary and preserve its clock. */
  updateIfCurrent(params: {
    id: TaskId;
    input: Omit<UpdateTaskInput, "updatedAt">;
    expected: TaskWithDetail;
    validateContext?: () => Result<void>;
  }): Promise<Result<TaskWithDetail>>;
}

export interface ToduInternalTools {
  enrollment: {
    registerDevice(device: Device): Promise<Result<Device>>;
    attachSource(source: EnrollmentSource, signal?: AbortSignal): Promise<Result<void>>;
  };
  syncRuntime: {
    workflowIntent: import("./sync-workflow-intent.js").SyncWorkflowIntentTools;
    captureTaskState: ReturnType<
      typeof import("./sync-task-state-guard.js").createSyncTaskStateCapture
    >;
    persistActorMappings: ReturnType<
      typeof import("./sync-task-state-guard.js").createSyncActorMappingWriter
    >;
    /** Verify scoped live lifecycle metadata and immediately invoke a host-only continuation. */
    withCurrentTaskLifecycle(params: {
      binding: IntegrationBinding;
      observations: readonly SyncLocalTaskObservation[];
      isCurrentHost: () => boolean;
      run: () => Promise<void>;
    }): Promise<Result<void>>;
    /** Activate publication/roster observation only after the daemon commits its active dataset. */
    activateDeviceNetworking(): Promise<Result<import("./peer-connections.js").PeerReloadReport>>;
    /** Complete native local storage writes; does not wait for remote replication. */
    flush(): Promise<void>;
    contentRecovery: SyncContentRecoveryStore;
    tasks: SyncRuntimeTaskTools;
    notes: SyncRuntimeNoteTools;
    actors: SyncRuntimeActorTools;
    commentProvenance: SyncRuntimeCommentProvenanceTools;
  };
}

export interface ToduWithInternalTools extends Todu {
  __internal: ToduInternalTools;
}

// ============================================================================
// Stub factory — returns "not implemented" for all operations
// ============================================================================

function notImplemented(): Promise<Result<never, ToduError>> {
  return Promise.reject(new Error("Not implemented"));
}

export function createStubNamespaces(
  config: ToduConfig,
): Omit<Todu, "close" | "onChange" | "planning"> {
  const stub = () => notImplemented();

  return {
    device: {
      localId: stub,
      list: stub,
      rename: stub,
      setEndpoint: stub,
      remove: stub,
    },
    actor: {
      list: stub,
      create: stub,
      getOwner: stub,
      setOwner: stub,
      rename: stub,
      archive: stub,
      unarchive: stub,
    },
    project: {
      create: stub,
      list: stub,
      get: stub,
      update: stub,
      addAuthorizedActors: stub,
      removeAuthorizedActors: stub,
      setAuthorizedActors: stub,
      delete: stub,
    },
    task: {
      create: stub,
      list: stub,
      get: stub,
      update: stub,
      delete: stub,
      move: stub,
      search: stub,
    },
    label: {
      create: stub,
      list: stub,
      update: stub,
      delete: stub,
    },
    integration: {
      create: stub,
      list: stub,
      get: stub,
      update: stub,
      delete: stub,
      getStatus: stub,
      updateStatus: stub,
    },
    note: {
      create: stub,
      list: stub,
      get: stub,
      update: stub,
      delete: stub,
    },
    approval: {
      list: stub,
      approveTaskDescription: stub,
      approveNoteContent: stub,
    },
    recurring: {
      create: stub,
      list: stub,
      get: stub,
      update: stub,
      delete: stub,
      pause: stub,
      resume: stub,
      upcoming: stub,
      generate: stub,
      process: stub,
    },
    habit: {
      create: stub,
      list: stub,
      get: stub,
      update: stub,
      delete: stub,
      pause: stub,
      resume: stub,
      check: stub,
      uncheck: stub,
      streak: stub,
      history: stub,
    },
    sync: {
      serverStatus: () => ({ enabled: false, running: false, state: "disconnected" }),
      configureServer: stub,
      reloadPeers: async () => ({
        ok: true,
        value: { added: 0, retained: 0, removed: 0, errors: [] },
      }),
      start: () => Promise.resolve(),
      stop: () => Promise.resolve(),
      status: () => ({
        listener: { state: "disabled" },
        local: { mode: "standalone" as LocalSyncMode },
        remote: { state: "disconnected" as RemoteSyncState },
      }),
      onStatusChange: () => () => {},
      getCatalogId: () => "",
    },
    config: {
      get: () => config,
    },
  };
}
