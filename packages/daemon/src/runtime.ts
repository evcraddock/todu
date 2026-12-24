import type { DocumentId } from "@automerge/automerge-repo";
import { Repo } from "@automerge/automerge-repo/slim";
import { NodeFSStorageAdapter } from "@automerge/automerge-repo-storage-nodefs";
import {
  type BootstrapOwnerActor,
  err,
  ok,
  type RemoteSyncConfig,
  type RemoteSyncSettings,
  type Result,
  resolveConfigPath,
  resolveStoragePath,
  type SyncListenerConfig,
} from "@todu/core";
import {
  addRemoteSyncAdapter,
  beginCatalogJoinSwitch,
  createTodu,
  type EnrollmentSource,
  initJoinStorage,
  registerHabitProcessor,
  type Storage,
  type Todu,
  type ToduWithInternalTools,
} from "@todu/engine";
import { createCoreNamespaceHandlers, mergeNamespaceHandlerSets } from "./core-rpc-adapters.js";
import { createEnrollmentRuntime } from "./enrollment-runtime.js";
import {
  createDaemonLogger,
  type DaemonLogger,
  type DaemonLogLevel,
  resolveDaemonLogLevelFromEnv,
} from "./logger.js";
import {
  createProtocolError,
  createProtocolErrorFrame,
  createProtocolSuccessFrame,
  type ProtocolRequestFrame,
} from "./protocol.js";
import {
  createDaemonRpcRouter,
  type DaemonRpcMethodHandler,
  type DaemonRpcNamespaceHandlers,
  DEFAULT_DAEMON_REQUEST_TIMEOUT_MS,
  DEFAULT_DAEMON_VERSION,
} from "./rpc.js";
import { createServerSettingsRuntime } from "./server-settings-runtime.js";
import { type LoadedConfiguredPlugin, loadConfiguredPlugins } from "./sync-plugin-loader.js";
import {
  createSyncPluginWorkerRuntime,
  resolveSyncPluginExecutionConfig,
} from "./sync-worker-runtime.js";
import {
  createUdsTransport,
  resolveUdsSocketPath,
  type UdsEndpoint,
  type UdsTransport,
} from "./transport.js";
import {
  createWorkerDependencyBlockedReason,
  createWorkerNotAssignedReason,
  createWorkerRegistry,
  findMissingRequiredWorkerDomains,
  type RegisteredWorkerSnapshot,
  WORKER_DOMAIN_CAPABILITIES,
  type WorkerDomainCapability,
  type WorkerLifecycleState,
  type WorkerLifecycleTransitionDetails,
  type WorkerRegistration,
  type WorkerRegistryError,
  type WorkerRuntimeHandle,
} from "./workers.js";

export const DAEMON_ROLES = ["node", "authority"] as const;

export type DaemonRole = (typeof DAEMON_ROLES)[number];

export function isDaemonRole(value: string): value is DaemonRole {
  return (DAEMON_ROLES as readonly string[]).includes(value);
}

export type DaemonRuntimeState = "stopped" | "starting" | "running" | "stopping";

export interface DaemonRuntimeConfig {
  storagePath?: string;
  role?: DaemonRole;
  remoteSync?: RemoteSyncConfig;
  remoteSyncSettings?: RemoteSyncSettings;
  configPath?: string;
  syncListener?: SyncListenerConfig;
  bootstrapOwnerActor?: BootstrapOwnerActor;
  socketPath?: string;
  socketMode?: number;
  daemonVersion?: string;
  requestTimeoutMs?: number;
  logLevel?: DaemonLogLevel;
  logger?: DaemonLogger;
  rpcMethodHandlers?: Partial<Record<string, DaemonRpcMethodHandler>>;
  rpcNamespaceHandlers?: DaemonRpcNamespaceHandlers;
  workerRegistrations?: WorkerRegistration[];
  enabledWorkerDomains?: WorkerDomainCapability[];
  assignedWorkerTypes?: string[];
  syncPluginModulePaths?: string[];
  syncPluginConfigs?: Record<string, Record<string, unknown>>;
}

export interface ResolvedDaemonRuntimeConfig {
  storagePath: string;
  role: DaemonRole;
  remoteSync?: RemoteSyncConfig;
  remoteSyncSettings: RemoteSyncSettings;
  configPath: string;
  syncListener?: SyncListenerConfig;
  bootstrapOwnerActor?: BootstrapOwnerActor;
  socketPath: string;
  socketMode: number;
  daemonVersion: string;
  requestTimeoutMs: number;
  logLevel: DaemonLogLevel;
  enabledWorkerDomains: WorkerDomainCapability[];
  assignedWorkerTypes?: string[];
  syncPluginModulePaths?: string[];
  syncPluginConfigs?: Record<string, Record<string, unknown>>;
}

export interface DaemonRuntimeStatus {
  state: DaemonRuntimeState;
  role: DaemonRole;
  startedAt?: string;
  catalogId?: string;
  transport?: UdsEndpoint;
}

export interface DaemonRuntime {
  start(): Promise<DaemonRuntimeStatus>;
  stop(): Promise<void>;
  status(): DaemonRuntimeStatus;
  config(): ResolvedDaemonRuntimeConfig;
  registerWorker(
    registration: WorkerRegistration,
  ): Result<RegisteredWorkerSnapshot, WorkerRegistryError>;
  transitionWorkerState(
    workerType: string,
    state: WorkerLifecycleState,
    details?: WorkerLifecycleTransitionDetails,
  ): Result<RegisteredWorkerSnapshot, WorkerRegistryError>;
  getWorker(workerType: string): RegisteredWorkerSnapshot | undefined;
  listWorkers(): RegisteredWorkerSnapshot[];
}

interface JoinOperationResult {
  mode: "check" | "join";
  previousCatalogId: string;
  targetCatalogId: string;
  switched: boolean;
  rolledBack: boolean;
}

export function createDaemonRuntime(config: DaemonRuntimeConfig = {}): DaemonRuntime {
  const resolvedStoragePath = config.storagePath ?? resolveStoragePath();
  const resolvedSocketPath = resolveUdsSocketPath(resolvedStoragePath, config.socketPath);
  const resolvedLogLevel = config.logLevel ?? resolveDaemonLogLevelFromEnv(process.env);
  const resolvedEnabledWorkerDomains = resolveEnabledWorkerDomains(config.enabledWorkerDomains);
  const assignmentResolution = resolveAssignedWorkerTypes(config.assignedWorkerTypes);
  const pluginPathResolution = resolveSyncPluginModulePaths(config.syncPluginModulePaths);
  const pluginConfigResolution = resolveSyncPluginConfigs(config.syncPluginConfigs);

  const resolvedConfig: ResolvedDaemonRuntimeConfig = {
    storagePath: resolvedStoragePath,
    role: config.role ?? "node",
    remoteSync: config.remoteSync,
    remoteSyncSettings:
      config.remoteSyncSettings ??
      (config.remoteSync ? { ...config.remoteSync, enabled: true } : { enabled: false }),
    configPath: resolveConfigPath(config.configPath),
    syncListener: config.syncListener,
    bootstrapOwnerActor: config.bootstrapOwnerActor,
    socketPath: resolvedSocketPath,
    socketMode: config.socketMode ?? 0o600,
    daemonVersion:
      config.daemonVersion ?? process.env.TODU_DAEMON_VERSION ?? DEFAULT_DAEMON_VERSION,
    requestTimeoutMs:
      config.requestTimeoutMs ??
      parsePositiveInteger(process.env.TODU_DAEMON_REQUEST_TIMEOUT_MS) ??
      DEFAULT_DAEMON_REQUEST_TIMEOUT_MS,
    logLevel: resolvedLogLevel,
    enabledWorkerDomains: resolvedEnabledWorkerDomains,
    assignedWorkerTypes: assignmentResolution.assignedWorkerTypes,
    syncPluginModulePaths: pluginPathResolution.modulePaths,
    syncPluginConfigs: pluginConfigResolution.syncPluginConfigs,
  };

  let todu: Todu | null = null;
  let openingDataset: Promise<Todu | null> | null = null;
  let startPromise: Promise<DaemonRuntimeStatus> | null = null;
  let stopPromise: Promise<void> | null = null;
  let shutdownFailure: { error: unknown } | null = null;
  let joinPromise: Promise<JoinOperationResult> | null = null;
  let changeSubscriptionCleanup: (() => void) | null = null;
  let syncStatusSubscriptionCleanup: (() => void) | null = null;
  const workerRuntimes = new Map<string, WorkerRegistration["runtime"]>();
  const activeWorkerRuntimeHandles = new Map<string, WorkerRuntimeHandle>();
  const pendingWorkerStops = new Map<
    string,
    Promise<Result<RegisteredWorkerSnapshot, WorkerRegistryError>>
  >();
  const failedWorkerStops = new Map<string, WorkerRegistryError>();
  const loadedPlugins = new Map<string, LoadedConfiguredPlugin>();

  const runtimeStatus: DaemonRuntimeStatus = {
    state: "stopped",
    role: resolvedConfig.role,
  };

  const workerRegistry = createWorkerRegistry();

  const runtimeLogger =
    config.logger ??
    createDaemonLogger({
      component: "daemon.runtime",
      level: resolvedConfig.logLevel,
    });

  if (assignmentResolution.duplicateWorkerTypes.length > 0) {
    runtimeLogger.warn("duplicate worker assignment entries detected", {
      duplicateWorkerTypes: assignmentResolution.duplicateWorkerTypes,
      assignedWorkerTypes: resolvedConfig.assignedWorkerTypes ?? null,
    });
  }

  if (pluginPathResolution.duplicateModulePaths.length > 0) {
    runtimeLogger.warn("duplicate plugin module path entries detected", {
      duplicateModulePaths: pluginPathResolution.duplicateModulePaths,
      syncPluginModulePaths: resolvedConfig.syncPluginModulePaths ?? null,
    });
  }

  function createDependencyBlockedError(
    workerType: string,
    missingRequiredDomains: readonly WorkerDomainCapability[],
    blockedReason: string,
  ): WorkerRegistryError {
    return {
      code: "DEPENDENCY_BLOCKED",
      message: `Worker cannot transition to running because required domains are unavailable: ${workerType}`,
      details: {
        workerType,
        blockedReason,
        missingRequiredDomains,
        enabledWorkerDomains: resolvedConfig.enabledWorkerDomains,
      },
    };
  }

  function createNotAssignedError(workerType: string, blockedReason: string): WorkerRegistryError {
    return {
      code: "NOT_ASSIGNED",
      message: `Worker is not assigned to this daemon: ${workerType}`,
      details: {
        workerType,
        blockedReason,
        assignedWorkerTypes: resolvedConfig.assignedWorkerTypes ?? null,
      },
    };
  }

  function isWorkerAssigned(workerType: string): boolean {
    if (!resolvedConfig.assignedWorkerTypes) {
      return true;
    }

    return resolvedConfig.assignedWorkerTypes.includes(workerType);
  }

  function applyWorkerAssignmentGating(
    workerType: string,
  ): Result<RegisteredWorkerSnapshot, WorkerRegistryError> {
    const normalizedWorkerType = workerType.trim();
    const worker = workerRegistry.get(normalizedWorkerType);
    if (!worker) {
      return err({
        code: "NOT_FOUND",
        message: `Worker is not registered: ${normalizedWorkerType}`,
        details: {
          workerType: normalizedWorkerType,
        },
      });
    }

    if (isWorkerAssigned(worker.manifest.type)) {
      return ok(worker);
    }

    const blockedReason = createWorkerNotAssignedReason(worker.manifest.type);

    if (worker.state === "blocked" && worker.blockedReason === blockedReason) {
      return ok(worker);
    }

    const blockedTransition = workerRegistry.transition(normalizedWorkerType, "blocked", {
      blockedReason,
    });

    if (!blockedTransition.ok) {
      return blockedTransition;
    }

    runtimeLogger.warn("worker blocked by static assignment", {
      workerType: normalizedWorkerType,
      blockedReason,
      assignedWorkerTypes: resolvedConfig.assignedWorkerTypes ?? null,
    });

    return blockedTransition;
  }

  function applyWorkerDependencyGating(
    workerType: string,
  ): Result<RegisteredWorkerSnapshot, WorkerRegistryError> {
    const normalizedWorkerType = workerType.trim();
    const worker = workerRegistry.get(normalizedWorkerType);
    if (!worker) {
      return err({
        code: "NOT_FOUND",
        message: `Worker is not registered: ${normalizedWorkerType}`,
        details: {
          workerType: normalizedWorkerType,
        },
      });
    }

    const missingRequiredDomains = findMissingRequiredWorkerDomains(
      worker.manifest.requiredDomains,
      resolvedConfig.enabledWorkerDomains,
    );

    if (missingRequiredDomains.length === 0) {
      return ok(worker);
    }

    const blockedReason = createWorkerDependencyBlockedReason(missingRequiredDomains);

    if (worker.state === "blocked" && worker.blockedReason === blockedReason) {
      return ok(worker);
    }

    const blockedTransition = workerRegistry.transition(normalizedWorkerType, "blocked", {
      blockedReason,
    });

    if (!blockedTransition.ok) {
      return blockedTransition;
    }

    runtimeLogger.warn("worker blocked by required-domain gating", {
      workerType: normalizedWorkerType,
      blockedReason,
      missingRequiredDomains,
      enabledWorkerDomains: resolvedConfig.enabledWorkerDomains,
    });

    return blockedTransition;
  }

  function registerRuntimeWorker(
    registration: WorkerRegistration,
    options: { throwOnFailure: boolean },
  ): Result<RegisteredWorkerSnapshot, WorkerRegistryError> {
    const registerResult = workerRegistry.register(registration);
    if (!registerResult.ok) {
      if (options.throwOnFailure) {
        const workerType = registration.manifest?.type ?? "unknown";
        throw new Error(
          `Invalid worker registration for daemon runtime (${workerType}): ${registerResult.error.message}`,
        );
      }
      return registerResult;
    }

    workerRuntimes.set(registerResult.value.manifest.type, registration.runtime);

    const assignmentGateResult = applyWorkerAssignmentGating(registerResult.value.manifest.type);
    if (!assignmentGateResult.ok) {
      if (options.throwOnFailure) {
        throw new Error(
          `Failed to apply worker assignment gating for daemon runtime (${registerResult.value.manifest.type}): ${assignmentGateResult.error.message}`,
        );
      }
      return assignmentGateResult;
    }

    if (!isWorkerAssigned(registerResult.value.manifest.type)) {
      return assignmentGateResult;
    }

    const dependencyGateResult = applyWorkerDependencyGating(registerResult.value.manifest.type);
    if (!dependencyGateResult.ok) {
      if (options.throwOnFailure) {
        throw new Error(
          `Failed to apply worker dependency gating for daemon runtime (${registerResult.value.manifest.type}): ${dependencyGateResult.error.message}`,
        );
      }
      return dependencyGateResult;
    }

    return dependencyGateResult;
  }

  for (const registration of config.workerRegistrations ?? []) {
    registerRuntimeWorker(registration, {
      throwOnFailure: true,
    });
  }

  const enrollment = createEnrollmentRuntime({
    storagePath: resolvedConfig.storagePath,
    syncListener: resolvedConfig.syncListener,
    getTodu: () => todu,
    isRunning: () => runtimeStatus.state === "running",
    createTodu: (input) => createHostOwnedTodu(input),
    coordinateActivation: (joined, publish) => serverSettingsRuntime.activate(joined, publish),
    activateTodu(joinedTodu) {
      todu = joinedTodu;
      runtimeStatus.catalogId = joinedTodu.sync.getCatalogId();
      attachEventSubscriptions(joinedTodu);
      rpcRouter.dispatchEvent("data.changed", { catalog: { id: runtimeStatus.catalogId } });
      // Pristine enrollment does not load/start workers or replay host startup processing.
    },
    logger: runtimeLogger.child("enrollment"),
  });
  const serverSettingsRuntime = createServerSettingsRuntime({
    configPath: resolvedConfig.configPath,
    initialSettings: resolvedConfig.remoteSyncSettings,
    env: { ...process.env },
    getTodu: () => todu,
    isRunning: () => runtimeStatus.state === "running" && !joinPromise,
    onConfigured(settings) {
      resolvedConfig.remoteSyncSettings = settings;
      resolvedConfig.remoteSync =
        settings.enabled && settings.server ? { server: settings.server } : undefined;
    },
  });
  const defaultNamespaceHandlers = mergeNamespaceHandlerSets(
    mergeNamespaceHandlerSets(
      mergeNamespaceHandlerSets(
        createCoreNamespaceHandlers({
          // The transport opens before the catalog. Only dataset-backed RPCs wait;
          // daemon status and pending enrollment still work without an active dataset.
          getTodu: () => todu ?? openingDataset,
        }),
        createJoinSyncNamespaceHandlers(),
      ),
      enrollment.handlers,
    ),
    mergeNamespaceHandlerSets(createWorkerNamespaceHandlers(), serverSettingsRuntime.handlers),
  );

  const rpcLogger = runtimeLogger.child("rpc");

  const rpcRouter = createDaemonRpcRouter({
    methodHandlers: config.rpcMethodHandlers,
    namespaceHandlers: mergeNamespaceHandlerSets(
      defaultNamespaceHandlers,
      config.rpcNamespaceHandlers ?? {},
    ),
    logger: rpcLogger,
  });

  const transport = createUdsTransport({
    storagePath: resolvedConfig.storagePath,
    socketPath: resolvedConfig.socketPath,
    socketMode: resolvedConfig.socketMode,
    onConnection: rpcRouter.createConnectionHandler(
      () => ({
        daemonVersion: resolvedConfig.daemonVersion,
        role: runtimeStatus.role,
        catalogId: todu?.sync.getCatalogId() ?? runtimeStatus.catalogId ?? null,
        runtimeState: runtimeStatus.state,
        startedAt: runtimeStatus.startedAt ?? null,
        transport: runtimeStatus.transport
          ? {
              kind: runtimeStatus.transport.kind,
              path: runtimeStatus.transport.path,
              mode: runtimeStatus.transport.mode,
            }
          : null,
      }),
      {
        requestTimeoutMs: resolvedConfig.requestTimeoutMs,
      },
    ),
  });

  function clearEventSubscriptions(): void {
    if (changeSubscriptionCleanup) {
      changeSubscriptionCleanup();
      changeSubscriptionCleanup = null;
    }

    if (syncStatusSubscriptionCleanup) {
      syncStatusSubscriptionCleanup();
      syncStatusSubscriptionCleanup = null;
    }
  }

  function attachEventSubscriptions(activeTodu: Todu): void {
    clearEventSubscriptions();
    if (runtimeStatus.state !== "running") {
      return;
    }

    changeSubscriptionCleanup = activeTodu.onChange(() => {
      rpcRouter.dispatchEvent("data.changed", {
        catalog: {
          id: todu?.sync.getCatalogId() ?? runtimeStatus.catalogId ?? null,
        },
      });
    });

    syncStatusSubscriptionCleanup = activeTodu.sync.onStatusChange((status) => {
      rpcRouter.dispatchEvent("sync.statusChanged", status);
    });
  }

  function cloneStatus(): DaemonRuntimeStatus {
    return {
      state: runtimeStatus.state,
      role: runtimeStatus.role,
      startedAt: runtimeStatus.startedAt,
      catalogId: runtimeStatus.catalogId,
      transport: runtimeStatus.transport,
    };
  }

  function startWorkerExecution(
    workerType: string,
  ): Result<RegisteredWorkerSnapshot, WorkerRegistryError> {
    if (!todu)
      return err({
        code: "START_FAILED",
        message: "Pending enrollment has no active dataset; workers are not started",
      });
    const normalizedWorkerType = workerType.trim();
    const worker = workerRegistry.get(normalizedWorkerType);
    if (!worker) {
      return err({
        code: "NOT_FOUND",
        message: `Worker is not registered: ${normalizedWorkerType}`,
        details: {
          workerType: normalizedWorkerType,
        },
      });
    }

    if (
      pendingWorkerStops.has(normalizedWorkerType) ||
      failedWorkerStops.has(normalizedWorkerType)
    ) {
      return err({
        code: "STOP_FAILED",
        message: `Worker cleanup is pending or failed: ${normalizedWorkerType}`,
      });
    }

    const assignmentGateResult = applyWorkerAssignmentGating(normalizedWorkerType);
    if (!assignmentGateResult.ok) {
      return assignmentGateResult;
    }

    if (!isWorkerAssigned(assignmentGateResult.value.manifest.type)) {
      return assignmentGateResult;
    }

    const dependencyGateResult = applyWorkerDependencyGating(normalizedWorkerType);
    if (!dependencyGateResult.ok) {
      return dependencyGateResult;
    }

    const missingRequiredDomains = findMissingRequiredWorkerDomains(
      dependencyGateResult.value.manifest.requiredDomains,
      resolvedConfig.enabledWorkerDomains,
    );
    if (missingRequiredDomains.length > 0) {
      return dependencyGateResult;
    }

    if (activeWorkerRuntimeHandles.has(dependencyGateResult.value.manifest.type)) {
      return ok(dependencyGateResult.value);
    }

    const runtime = workerRuntimes.get(dependencyGateResult.value.manifest.type);
    if (!runtime) {
      return err({
        code: "NOT_FOUND",
        message: `Worker runtime is not registered: ${dependencyGateResult.value.manifest.type}`,
        details: {
          workerType: dependencyGateResult.value.manifest.type,
        },
      });
    }

    try {
      const runtimeHandle = runtime.start();
      activeWorkerRuntimeHandles.set(dependencyGateResult.value.manifest.type, runtimeHandle);

      const transitionResult = workerRegistry.transition(
        dependencyGateResult.value.manifest.type,
        "running",
      );
      if (!transitionResult.ok) {
        stopWorkerExecution(dependencyGateResult.value.manifest.type);
        return transitionResult;
      }

      runtimeLogger.info("worker started", {
        workerType: dependencyGateResult.value.manifest.type,
      });

      return transitionResult;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      workerRegistry.transition(dependencyGateResult.value.manifest.type, "error", {
        errorMessage,
      });

      runtimeLogger.error("worker start failed", {
        workerType: dependencyGateResult.value.manifest.type,
        error: errorMessage,
      });

      return err({
        code: "START_FAILED",
        message: `Worker failed to start: ${dependencyGateResult.value.manifest.type}`,
        details: {
          workerType: dependencyGateResult.value.manifest.type,
          errorMessage,
        },
      });
    }
  }

  function stopWorkerExecution(
    workerType: string,
  ): Result<RegisteredWorkerSnapshot, WorkerRegistryError> {
    const normalizedWorkerType = workerType.trim();
    const worker = workerRegistry.get(normalizedWorkerType);
    if (!worker) {
      return err({
        code: "NOT_FOUND",
        message: `Worker is not registered: ${normalizedWorkerType}`,
        details: {
          workerType: normalizedWorkerType,
        },
      });
    }

    const failure = failedWorkerStops.get(worker.manifest.type);
    if (failure) return err(failure);
    if (pendingWorkerStops.has(worker.manifest.type)) return ok(worker);

    const runtimeHandle = activeWorkerRuntimeHandles.get(worker.manifest.type);

    if (!runtimeHandle) {
      if (worker.state === "running") {
        return workerRegistry.transition(worker.manifest.type, "stopped");
      }

      return ok(worker);
    }

    const completed = (): Result<RegisteredWorkerSnapshot, WorkerRegistryError> => {
      pendingWorkerStops.delete(worker.manifest.type);
      activeWorkerRuntimeHandles.delete(worker.manifest.type);
      const result = workerRegistry.transition(worker.manifest.type, "stopped");
      if (!result.ok) return failed(result.error.message);
      runtimeLogger.info("worker stopped", { workerType: worker.manifest.type });
      return result;
    };
    const failed = (error: unknown): Result<RegisteredWorkerSnapshot, WorkerRegistryError> => {
      pendingWorkerStops.delete(worker.manifest.type);
      activeWorkerRuntimeHandles.delete(worker.manifest.type);
      const errorMessage = getErrorMessage(error);
      workerRegistry.transition(worker.manifest.type, "error", { errorMessage });
      const failure: WorkerRegistryError = {
        code: "STOP_FAILED",
        message: `Worker failed to stop: ${worker.manifest.type}: ${errorMessage}`,
        details: { workerType: worker.manifest.type, errorMessage },
      };
      failedWorkerStops.set(worker.manifest.type, failure);
      runtimeLogger.error("worker stop failed", {
        workerType: worker.manifest.type,
        error: errorMessage,
      });
      return err(failure);
    };

    try {
      const completion = runtimeHandle.stop();
      if (completion !== undefined) {
        pendingWorkerStops.set(
          worker.manifest.type,
          Promise.resolve(completion).then(completed, failed),
        );
        return ok(worker);
      }
      return completed();
    } catch (error) {
      return failed(error);
    }
  }

  function startRegisteredWorkers(): void {
    if (runtimeStatus.state !== "running") {
      return;
    }
    const workers = workerRegistry.list();
    for (const worker of workers) {
      const startResult = startWorkerExecution(worker.manifest.type);
      if (!startResult.ok && startResult.error.code !== "NOT_FOUND") {
        runtimeLogger.warn("worker did not start", {
          workerType: worker.manifest.type,
          code: startResult.error.code,
          message: startResult.error.message,
        });
      }
    }
  }

  async function stopActiveWorkers(): Promise<void> {
    for (const workerType of Array.from(activeWorkerRuntimeHandles.keys()).sort()) {
      stopWorkerExecution(workerType);
    }
    await Promise.all(pendingWorkerStops.values());
    if (failedWorkerStops.size > 0) {
      throw new Error(
        Array.from(failedWorkerStops.values(), (failure) => failure.message).join("; "),
      );
    }
  }

  async function loadConfiguredPluginWorkers(): Promise<void> {
    if (
      !resolvedConfig.syncPluginModulePaths ||
      resolvedConfig.syncPluginModulePaths.length === 0
    ) {
      return;
    }

    const unresolvedModulePaths = resolvedConfig.syncPluginModulePaths.filter((modulePath) =>
      Array.from(loadedPlugins.values()).every((plugin) => plugin.modulePath !== modulePath),
    );

    if (unresolvedModulePaths.length === 0) {
      return;
    }

    const loadResult = await loadConfiguredPlugins({
      modulePaths: unresolvedModulePaths,
    });

    for (const failure of loadResult.failures) {
      runtimeLogger.warn("plugin load failed", {
        code: failure.code,
        message: failure.message,
        ...(failure.details ?? {}),
      });
    }

    for (const loadedPlugin of loadResult.loadedPlugins) {
      const pluginConfig = {
        ...(resolvedConfig.syncPluginConfigs?.[loadedPlugin.manifest.name] ?? {}),
      };
      let workerRegistration: WorkerRegistration;

      if (loadedPlugin.kind === "sync-provider") {
        const pluginConfigResolution = resolveSyncPluginExecutionConfig(
          loadedPlugin.manifest.name,
          pluginConfig,
        );

        for (const warningMessage of pluginConfigResolution.warnings) {
          runtimeLogger.warn(warningMessage, {
            pluginName: loadedPlugin.manifest.name,
            pluginVersion: loadedPlugin.manifest.version,
            modulePath: loadedPlugin.modulePath,
          });
        }

        workerRegistration = {
          manifest: loadedPlugin.workerRegistration.manifest,
          runtime: createSyncPluginWorkerRuntime({
            pluginName: loadedPlugin.manifest.name,
            pluginVersion: loadedPlugin.manifest.version,
            modulePath: loadedPlugin.modulePath,
            authorityId: resolvedConfig.socketPath,
            provider: loadedPlugin.provider,
            providerApiVersion: loadedPlugin.manifest.apiVersion,
            config: pluginConfigResolution.config,
            logger: runtimeLogger,
            getTodu: () => todu,
          }),
        };
      } else {
        let workerRuntime: WorkerRegistration["runtime"];
        try {
          workerRuntime = loadedPlugin.createRuntime({
            capabilities: Object.freeze({ awaitableStop: true }),
            getTodu: () => todu,
            logger: runtimeLogger.child(`plugin.${loadedPlugin.manifest.name}`),
            config: pluginConfig,
          });
        } catch (error) {
          runtimeLogger.warn("worker plugin runtime creation failed", {
            pluginName: loadedPlugin.manifest.name,
            pluginVersion: loadedPlugin.manifest.version,
            modulePath: loadedPlugin.modulePath,
            error: error instanceof Error ? error.message : String(error),
          });
          continue;
        }

        workerRegistration = {
          manifest: loadedPlugin.workerRegistration.manifest,
          runtime: workerRuntime,
        };
      }

      const registrationResult = registerRuntimeWorker(workerRegistration, {
        throwOnFailure: false,
      });

      if (!registrationResult.ok) {
        runtimeLogger.warn("plugin worker registration failed", {
          modulePath: loadedPlugin.modulePath,
          pluginKind: loadedPlugin.kind,
          pluginName: loadedPlugin.manifest.name,
          pluginVersion: loadedPlugin.manifest.version,
          workerType: workerRegistration.manifest.type,
          code: registrationResult.error.code,
          message: registrationResult.error.message,
        });
        continue;
      }

      loadedPlugins.set(registrationResult.value.manifest.type, loadedPlugin);

      runtimeLogger.info("plugin loaded", {
        modulePath: loadedPlugin.modulePath,
        pluginKind: loadedPlugin.kind,
        pluginName: loadedPlugin.manifest.name,
        pluginVersion: loadedPlugin.manifest.version,
        workerType: registrationResult.value.manifest.type,
      });
    }
  }

  async function createHostOwnedTodu(input?: {
    joinedStorage?: Storage;
    enrollmentSource?: EnrollmentSource;
    skipProcessing?: boolean;
  }): Promise<Todu> {
    if (!input?.skipProcessing) registerHabitProcessor();

    return createTodu({
      storagePath: resolvedConfig.storagePath,
      joinedStorage: input?.joinedStorage,
      enrollmentSource: input?.enrollmentSource ?? enrollment.initialSource(),
      enrollmentHttpHandler: enrollment.handleHttp,
      remoteSync: resolvedConfig.remoteSync,
      remoteSyncSettings: resolvedConfig.remoteSyncSettings,
      syncListener: resolvedConfig.syncListener,
      registeredPeerConnections: true,
      bootstrapOwnerActor: resolvedConfig.bootstrapOwnerActor,
      syncLogger: runtimeLogger.child("remote-sync"),
      startupTemplateProcessing: {
        enabled: !input?.skipProcessing,
      },
    });
  }

  async function activateDeviceNetworking(instance: Todu): Promise<void> {
    const result = await (
      instance as ToduWithInternalTools
    ).__internal.syncRuntime.activateDeviceNetworking();
    if (!result.ok)
      runtimeLogger.warn("Device networking activation failed; local operations remain available", {
        error: result.error,
      });
  }

  async function startInternal(): Promise<DaemonRuntimeStatus> {
    runtimeStatus.state = "starting";
    runtimeLogger.info("daemon runtime start requested", {
      role: runtimeStatus.role,
      socketPath: resolvedConfig.socketPath,
    });

    try {
      rpcRouter.start();
      const transportReady = transport.start();
      openingDataset = transportReady.then(async () => {
        const pendingSetup = await enrollment.startPending();
        return pendingSetup ? null : createHostOwnedTodu();
      });
      const [endpoint, startedTodu] = await Promise.all([transportReady, openingDataset]);

      todu = startedTodu;
      openingDataset = null;
      runtimeStatus.state = "running";
      runtimeStatus.startedAt = new Date().toISOString();
      runtimeStatus.catalogId = startedTodu?.sync.getCatalogId();
      runtimeStatus.transport = endpoint;

      if (startedTodu) {
        await activateDeviceNetworking(startedTodu);
        await loadConfiguredPluginWorkers();
        attachEventSubscriptions(startedTodu);
        startRegisteredWorkers();
      }
      enrollment.resume();

      runtimeLogger.info("daemon runtime started", {
        role: runtimeStatus.role,
        socketPath: endpoint.path,
        catalogId: runtimeStatus.catalogId,
      });

      return cloneStatus();
    } catch (error) {
      openingDataset = null;
      try {
        await stopActiveWorkers();
      } catch (cleanupError) {
        shutdownFailure = { error: cleanupError };
        runtimeLogger.error("worker cleanup failed after daemon start failure", {
          error: getErrorMessage(cleanupError),
        });
      }
      clearEventSubscriptions();
      await enrollment.stop();
      await safeStopTransport(transport);
      runtimeStatus.state = "stopped";
      runtimeStatus.startedAt = undefined;
      runtimeStatus.catalogId = undefined;
      runtimeStatus.transport = undefined;
      todu = null;
      runtimeLogger.error("daemon runtime failed to start", {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  function createJoinSyncNamespaceHandlers(): DaemonRpcNamespaceHandlers {
    return {
      sync: {
        join: async (request) => {
          const parsedRequest = parseJoinRequest(request);
          if ("error" in parsedRequest) {
            return parsedRequest.error;
          }

          if (serverSettingsRuntime.isBusy())
            return createProtocolErrorFrame(
              request.id,
              createProtocolError(
                "CONFLICT",
                "Server configuration is in progress; retry the dataset switch afterward",
              ),
            );
          if (joinPromise) {
            return createProtocolErrorFrame(
              request.id,
              createProtocolError("CONFLICT", "Join operation already in progress", {
                method: request.method,
              }),
            );
          }

          joinPromise = executeJoinOperation(
            parsedRequest.targetCatalogId,
            parsedRequest.checkOnly,
          );

          try {
            const result = await joinPromise;
            return createProtocolSuccessFrame(request.id, result);
          } catch (error) {
            return createProtocolErrorFrame(request.id, error);
          } finally {
            joinPromise = null;
          }
        },
      },
    };
  }

  function createWorkerNamespaceHandlers(): DaemonRpcNamespaceHandlers {
    return {
      worker: {
        status: (request) => {
          const workerTypeParam = request.params.workerType;

          let workers: RegisteredWorkerSnapshot[];
          if (workerTypeParam === undefined) {
            workers = workerRegistry.list();
          } else {
            if (typeof workerTypeParam !== "string" || workerTypeParam.trim().length === 0) {
              return createProtocolErrorFrame(
                request.id,
                createProtocolError(
                  "BAD_REQUEST",
                  "worker.status requires optional params.workerType as a non-empty string",
                  {
                    field: "workerType",
                  },
                ),
              );
            }

            const normalizedWorkerType = workerTypeParam.trim();
            const worker = workerRegistry.get(normalizedWorkerType);
            if (!worker) {
              return createProtocolErrorFrame(
                request.id,
                createProtocolError(
                  "NOT_FOUND",
                  `Worker is not registered: ${normalizedWorkerType}`,
                  {
                    workerType: normalizedWorkerType,
                  },
                ),
              );
            }

            workers = [worker];
          }

          return createProtocolSuccessFrame(request.id, {
            workers: workers.map((worker) => {
              const missingRequiredDomains = findMissingRequiredWorkerDomains(
                worker.manifest.requiredDomains,
                resolvedConfig.enabledWorkerDomains,
              );

              return {
                type: worker.manifest.type,
                state: worker.state,
                blockedReason: worker.blockedReason ?? null,
                errorMessage: worker.errorMessage ?? null,
                updatedAt: worker.updatedAt,
                requiredDomains: [...worker.manifest.requiredDomains],
                optionalDomains: worker.manifest.optionalDomains
                  ? [...worker.manifest.optionalDomains]
                  : [],
                roleHints: worker.manifest.roleHints ? [...worker.manifest.roleHints] : [],
                isAssigned: isWorkerAssigned(worker.manifest.type),
                missingRequiredDomains,
              };
            }),
            assignment: {
              assignedWorkerTypes: resolvedConfig.assignedWorkerTypes
                ? [...resolvedConfig.assignedWorkerTypes]
                : null,
            },
            enabledWorkerDomains: [...resolvedConfig.enabledWorkerDomains],
          });
        },
      },
    };
  }

  function parseJoinRequest(request: ProtocolRequestFrame):
    | {
        targetCatalogId: string;
        checkOnly: boolean;
      }
    | {
        error: ReturnType<typeof createProtocolErrorFrame>;
      } {
    const catalogIdParam = request.params.catalogId;

    if (typeof catalogIdParam !== "string" || catalogIdParam.trim().length === 0) {
      return {
        error: createProtocolErrorFrame(
          request.id,
          createProtocolError("BAD_REQUEST", "sync.join requires params.catalogId string", {
            field: "catalogId",
          }),
        ),
      };
    }

    const checkParam = request.params.check;
    if (checkParam !== undefined && typeof checkParam !== "boolean") {
      return {
        error: createProtocolErrorFrame(
          request.id,
          createProtocolError("BAD_REQUEST", "sync.join requires params.check boolean", {
            field: "check",
          }),
        ),
      };
    }

    const targetCatalogId = catalogIdParam.trim();
    if (!isValidJoinCodeFormat(targetCatalogId)) {
      return {
        error: createProtocolErrorFrame(
          request.id,
          createProtocolError("JOIN_FAILED", "Join validation failed", {
            stage: "validate-format",
            reason: "invalid_catalog_id_format",
            targetCatalogId,
          }),
        ),
      };
    }

    return {
      targetCatalogId,
      checkOnly: checkParam === true,
    };
  }

  async function executeJoinOperation(
    targetCatalogId: string,
    checkOnly: boolean,
  ): Promise<JoinOperationResult> {
    if (runtimeStatus.state !== "running" || !todu) {
      throw createProtocolError("PRECONDITION_FAILED", "Daemon runtime is not ready for join", {
        state: runtimeStatus.state,
      });
    }

    const previousCatalogId = todu.sync.getCatalogId();

    if (targetCatalogId === previousCatalogId) {
      return {
        mode: checkOnly ? "check" : "join",
        previousCatalogId,
        targetCatalogId,
        switched: false,
        rolledBack: false,
      };
    }

    await validateJoinTarget(targetCatalogId);

    if (checkOnly) {
      return {
        mode: "check",
        previousCatalogId,
        targetCatalogId,
        switched: false,
        rolledBack: false,
      };
    }

    const targetDocumentId = targetCatalogId as DocumentId;
    try {
      await stopActiveWorkers();
    } catch (error) {
      throw createProtocolError("JOIN_FAILED", "Worker shutdown failed before dataset switch", {
        stage: "worker-stop",
        error: getErrorMessage(error),
      });
    }
    const tx = beginCatalogJoinSwitch(resolvedConfig.storagePath, targetDocumentId);
    const previousTodu = todu;

    try {
      clearEventSubscriptions();
      todu = null;
      await previousTodu.close();

      const joinedTodu = await createHostOwnedTodu();

      todu = joinedTodu;
      runtimeStatus.catalogId = joinedTodu.sync.getCatalogId();
      attachEventSubscriptions(joinedTodu);
      startRegisteredWorkers();
      tx.commit();
      await activateDeviceNetworking(joinedTodu);

      return {
        mode: "join",
        previousCatalogId,
        targetCatalogId,
        switched: runtimeStatus.catalogId === targetCatalogId,
        rolledBack: false,
      };
    } catch (error) {
      tx.rollback();

      let restoredCatalogId = previousCatalogId;
      try {
        const restoredTodu = await createHostOwnedTodu();
        todu = restoredTodu;
        runtimeStatus.catalogId = restoredTodu.sync.getCatalogId();
        restoredCatalogId = runtimeStatus.catalogId;
        await activateDeviceNetworking(restoredTodu);
        attachEventSubscriptions(restoredTodu);
        startRegisteredWorkers();
      } catch (restoreError) {
        runtimeLogger.error("daemon join rollback restore failed", {
          previousCatalogId,
          targetCatalogId,
          switchError: getErrorMessage(error),
          restoreError: getErrorMessage(restoreError),
        });

        todu = null;
        clearEventSubscriptions();
        runtimeStatus.catalogId = undefined;

        throw createProtocolError(
          "JOIN_FAILED",
          "Join failed and rollback restore could not recover runtime",
          {
            stage: "rollback-restore",
            previousCatalogId,
            targetCatalogId,
            switchError: getErrorMessage(error),
            restoreError: getErrorMessage(restoreError),
          },
        );
      }

      throw createProtocolError(
        "JOIN_FAILED",
        "Join switch failed; rolled back to previous catalog",
        {
          stage: "switch",
          previousCatalogId,
          targetCatalogId,
          restoredCatalogId,
          cause: getErrorMessage(error),
        },
      );
    }
  }

  async function validateJoinTarget(targetCatalogId: string): Promise<void> {
    const validationRepo = new Repo({
      storage: new NodeFSStorageAdapter(resolvedConfig.storagePath),
    });

    if (resolvedConfig.remoteSync) {
      const validationAdapter = addRemoteSyncAdapter(
        validationRepo,
        resolvedConfig.remoteSync.server,
      );
      await validationAdapter.whenReady();
    }

    try {
      const validationStorage = await initJoinStorage(
        resolvedConfig.storagePath,
        targetCatalogId as DocumentId,
        validationRepo,
        resolvedConfig.bootstrapOwnerActor,
      );
      await validationStorage.close();
    } catch (error) {
      try {
        await validationRepo.shutdown();
      } catch {
        // Safe to ignore during validation cleanup.
      }

      throw createProtocolError("JOIN_FAILED", "Join validation failed", {
        stage: "validate-reachability",
        targetCatalogId,
        cause: getErrorMessage(error),
      });
    }
  }

  return {
    async start(): Promise<DaemonRuntimeStatus> {
      if (shutdownFailure) {
        throw new Error("Previous daemon shutdown failed; storage completion is unconfirmed", {
          cause: shutdownFailure.error,
        });
      }
      if (stopPromise) {
        await stopPromise;
      }
      if (runtimeStatus.state === "running") {
        return cloneStatus();
      }

      if (startPromise) {
        return startPromise;
      }

      startPromise = startInternal().finally(() => {
        startPromise = null;
      });

      return startPromise;
    },

    async stop(): Promise<void> {
      if (shutdownFailure) {
        throw shutdownFailure.error;
      }
      if (stopPromise) {
        return stopPromise;
      }

      // Awaited promises alone do not keep Node alive after the listener and clients close.
      const shutdownKeepAlive = setInterval(() => {}, 1_000);
      stopPromise = (async () => {
        if (startPromise) {
          try {
            await startPromise;
          } catch {
            // start() failure already reset runtime status
          }
        }

        runtimeLogger.info("daemon runtime stop requested", {
          role: runtimeStatus.role,
          state: runtimeStatus.state,
        });

        runtimeStatus.state = "stopping";

        try {
          const requestsDrained = rpcRouter.stop();
          await enrollment.stop();
          clearEventSubscriptions();
          const drained = await Promise.allSettled([
            stopActiveWorkers(),
            transport.stop(() => requestsDrained),
          ]);
          const failures = drained.filter((result) => result.status === "rejected");
          if (failures.length === 1) throw failures[0].reason;
          if (failures.length > 1) {
            throw new AggregateError(
              failures.map((result) => result.reason),
              "Daemon shutdown drain failed",
            );
          }
          // An accepted join may replace the engine while requests are draining.
          const currentTodu = todu;
          todu = null;

          if (currentTodu) {
            await currentTodu.close();
          }
        } catch (error) {
          shutdownFailure = { error };
          runtimeLogger.error("daemon runtime shutdown failed", {
            error: error instanceof Error ? error.message : String(error),
          });
          throw error;
        } finally {
          runtimeStatus.state = "stopped";
          runtimeStatus.startedAt = undefined;
          runtimeStatus.catalogId = undefined;
          runtimeStatus.transport = undefined;
        }
        runtimeLogger.info("daemon runtime stopped", {
          role: runtimeStatus.role,
        });
      })().finally(() => {
        clearInterval(shutdownKeepAlive);
        stopPromise = null;
      });

      return stopPromise;
    },

    registerWorker(registration): Result<RegisteredWorkerSnapshot, WorkerRegistryError> {
      const registerResult = workerRegistry.register(registration);
      if (!registerResult.ok) {
        return registerResult;
      }

      workerRuntimes.set(registerResult.value.manifest.type, registration.runtime);

      const assignmentGateResult = applyWorkerAssignmentGating(registerResult.value.manifest.type);
      if (!assignmentGateResult.ok) {
        return assignmentGateResult;
      }

      if (!isWorkerAssigned(registerResult.value.manifest.type)) {
        return assignmentGateResult;
      }

      const dependencyGateResult = applyWorkerDependencyGating(registerResult.value.manifest.type);
      if (!dependencyGateResult.ok) {
        return dependencyGateResult;
      }

      if (runtimeStatus.state === "running") {
        return startWorkerExecution(registerResult.value.manifest.type);
      }

      return dependencyGateResult;
    },

    transitionWorkerState(
      workerType,
      state,
      details,
    ): Result<RegisteredWorkerSnapshot, WorkerRegistryError> {
      const stopFailure = failedWorkerStops.get(workerType.trim());
      if (stopFailure) return err(stopFailure);
      if (state !== "stopped" && pendingWorkerStops.has(workerType.trim())) {
        return err({
          code: "STOP_FAILED",
          message: `Worker stop is still pending: ${workerType.trim()}`,
        });
      }
      if (state !== "running") {
        if (state === "stopped") {
          return stopWorkerExecution(workerType);
        }

        const normalizedWorkerType = workerType.trim();
        const worker = workerRegistry.get(normalizedWorkerType);
        if (worker && activeWorkerRuntimeHandles.has(worker.manifest.type)) {
          const stopResult = stopWorkerExecution(worker.manifest.type);
          if (!stopResult.ok) {
            return stopResult;
          }
          if (pendingWorkerStops.has(worker.manifest.type)) {
            return err({
              code: "STOP_FAILED",
              message: `Worker stop is still pending: ${worker.manifest.type}`,
            });
          }
        }

        return workerRegistry.transition(workerType, state, details);
      }

      const assignmentGateResult = applyWorkerAssignmentGating(workerType);
      if (!assignmentGateResult.ok) {
        return assignmentGateResult;
      }

      if (!isWorkerAssigned(assignmentGateResult.value.manifest.type)) {
        const blockedReason =
          assignmentGateResult.value.blockedReason ??
          createWorkerNotAssignedReason(assignmentGateResult.value.manifest.type);
        return err(createNotAssignedError(assignmentGateResult.value.manifest.type, blockedReason));
      }

      const dependencyGateResult = applyWorkerDependencyGating(workerType);
      if (!dependencyGateResult.ok) {
        return dependencyGateResult;
      }

      const missingRequiredDomains = findMissingRequiredWorkerDomains(
        dependencyGateResult.value.manifest.requiredDomains,
        resolvedConfig.enabledWorkerDomains,
      );

      if (missingRequiredDomains.length > 0) {
        const blockedReason =
          dependencyGateResult.value.blockedReason ??
          createWorkerDependencyBlockedReason(missingRequiredDomains);

        return err(
          createDependencyBlockedError(
            dependencyGateResult.value.manifest.type,
            missingRequiredDomains,
            blockedReason,
          ),
        );
      }

      if (runtimeStatus.state === "running") {
        return startWorkerExecution(dependencyGateResult.value.manifest.type);
      }

      return workerRegistry.transition(workerType, state, details);
    },

    getWorker(workerType): RegisteredWorkerSnapshot | undefined {
      return workerRegistry.get(workerType);
    },

    listWorkers(): RegisteredWorkerSnapshot[] {
      return workerRegistry.list();
    },

    status(): DaemonRuntimeStatus {
      return cloneStatus();
    },

    config(): ResolvedDaemonRuntimeConfig {
      return {
        storagePath: resolvedConfig.storagePath,
        role: resolvedConfig.role,
        remoteSync: resolvedConfig.remoteSync,
        remoteSyncSettings: { ...resolvedConfig.remoteSyncSettings },
        configPath: resolvedConfig.configPath,
        syncListener: resolvedConfig.syncListener,
        bootstrapOwnerActor: resolvedConfig.bootstrapOwnerActor,
        socketPath: resolvedConfig.socketPath,
        socketMode: resolvedConfig.socketMode,
        daemonVersion: resolvedConfig.daemonVersion,
        requestTimeoutMs: resolvedConfig.requestTimeoutMs,
        logLevel: resolvedConfig.logLevel,
        enabledWorkerDomains: [...resolvedConfig.enabledWorkerDomains],
        assignedWorkerTypes: resolvedConfig.assignedWorkerTypes
          ? [...resolvedConfig.assignedWorkerTypes]
          : undefined,
        syncPluginModulePaths: resolvedConfig.syncPluginModulePaths
          ? [...resolvedConfig.syncPluginModulePaths]
          : undefined,
        syncPluginConfigs: cloneSyncPluginConfigs(resolvedConfig.syncPluginConfigs),
      };
    },
  };
}

function isValidJoinCodeFormat(value: string): boolean {
  if (value.length < 10) {
    return false;
  }

  return /^[a-zA-Z0-9+/=_-]+$/.test(value);
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function resolveEnabledWorkerDomains(
  domains: readonly WorkerDomainCapability[] | undefined,
): WorkerDomainCapability[] {
  if (!domains) {
    return [...WORKER_DOMAIN_CAPABILITIES];
  }

  const normalized: WorkerDomainCapability[] = [];
  for (const domain of domains) {
    if (!normalized.includes(domain)) {
      normalized.push(domain);
    }
  }

  return normalized;
}

function resolveAssignedWorkerTypes(workerTypes: readonly string[] | undefined): {
  assignedWorkerTypes: string[] | undefined;
  duplicateWorkerTypes: string[];
} {
  if (!workerTypes) {
    return {
      assignedWorkerTypes: undefined,
      duplicateWorkerTypes: [],
    };
  }

  const normalized: string[] = [];
  const duplicates: string[] = [];

  for (const workerType of workerTypes) {
    const trimmedWorkerType = workerType.trim();
    if (!trimmedWorkerType) {
      continue;
    }

    if (normalized.includes(trimmedWorkerType)) {
      if (!duplicates.includes(trimmedWorkerType)) {
        duplicates.push(trimmedWorkerType);
      }
      continue;
    }

    normalized.push(trimmedWorkerType);
  }

  return {
    assignedWorkerTypes: normalized,
    duplicateWorkerTypes: duplicates,
  };
}

function resolveSyncPluginModulePaths(modulePaths: readonly string[] | undefined): {
  modulePaths: string[] | undefined;
  duplicateModulePaths: string[];
} {
  if (!modulePaths) {
    return {
      modulePaths: undefined,
      duplicateModulePaths: [],
    };
  }

  const normalized: string[] = [];
  const duplicates: string[] = [];

  for (const modulePath of modulePaths) {
    const trimmedModulePath = modulePath.trim();
    if (!trimmedModulePath) {
      continue;
    }

    if (normalized.includes(trimmedModulePath)) {
      if (!duplicates.includes(trimmedModulePath)) {
        duplicates.push(trimmedModulePath);
      }
      continue;
    }

    normalized.push(trimmedModulePath);
  }

  return {
    modulePaths: normalized,
    duplicateModulePaths: duplicates,
  };
}

function cloneSyncPluginConfigs(
  pluginConfigs: Record<string, Record<string, unknown>> | undefined,
): Record<string, Record<string, unknown>> | undefined {
  if (!pluginConfigs) {
    return undefined;
  }

  const cloned: Record<string, Record<string, unknown>> = {};

  for (const [pluginName, pluginConfig] of Object.entries(pluginConfigs)) {
    cloned[pluginName] = { ...pluginConfig };
  }

  return cloned;
}

function resolveSyncPluginConfigs(
  pluginConfigs: Record<string, Record<string, unknown>> | undefined,
): {
  syncPluginConfigs: Record<string, Record<string, unknown>> | undefined;
} {
  if (!pluginConfigs) {
    return {
      syncPluginConfigs: undefined,
    };
  }

  const normalized: Record<string, Record<string, unknown>> = {};

  for (const [pluginName, pluginConfig] of Object.entries(pluginConfigs)) {
    const trimmedPluginName = pluginName.trim();
    if (!trimmedPluginName) {
      continue;
    }

    normalized[trimmedPluginName] = pluginConfig;
  }

  return {
    syncPluginConfigs: normalized,
  };
}

function parsePositiveInteger(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }

  if (parsed < 1) {
    return undefined;
  }

  return Math.floor(parsed);
}

async function safeStopTransport(transport: UdsTransport): Promise<void> {
  try {
    await transport.stop();
  } catch {
    // best-effort cleanup path after start() failures
  }
}
