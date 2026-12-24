// Version of the local client/daemon RPC contract, not the Automerge sync protocol.
export const DAEMON_PROTOCOL_VERSION = "2";
export const LEGACY_DAEMON_PROTOCOL_VERSION = "1";

export function formatDaemonProtocolMismatch(
  client: string,
  details?: Record<string, unknown>,
): string {
  const daemonVersion = details?.expected;
  const clientVersion = details?.received;
  const versions =
    typeof daemonVersion === "string" && typeof clientVersion === "string"
      ? ` (daemon protocol ${daemonVersion}, client protocol ${clientVersion})`
      : "";
  if (
    typeof daemonVersion === "string" &&
    typeof clientVersion === "string" &&
    Number(daemonVersion) < Number(clientVersion)
  ) {
    return `${client} needs a newer Todu daemon${versions}. Update the standalone daemon and restart its service.`;
  }
  return `${client} and the running Todu daemon are incompatible${versions}. Update the older installation and reconnect.`;
}
