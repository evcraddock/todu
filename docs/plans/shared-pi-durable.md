# Shared Pi Durable runtime for Todu Electron

Electron starts one private utility process lazily on the first assistant request. The worker opens
one Pi Durable harness under `<Todu data directory>/assistant`; the dev and regular configurations
resolve separate storage locations. Neither the renderer nor an HTTP listener can call the worker
directly. On Electron quit, the host requests a clean close and terminates an unresponsive worker.

Electron keeps the existing model registry, sign-in, response streaming, and Todu daemon tool
bridge. The worker receives the public model descriptor and invokes the host for model calls.
Stored keys and OAuth tokens remain on the Electron side. Chat keeps its existing UI, including
Stop and Clear; a restart does not restore the chat transcript in the UI.

Worker code registers named workflows with their own instructions and extension sets. Chat alone
registers the chat tools. A second workflow creates its own conversation on the same harness;
it needs its own request entry point and result handling when it is added. Do not give a new
workflow chat tool access or display its events in chat by default. Quarterly synthesis is not
part of this change.

Each turn has a request ID. Reusing it in the same conversation after reopening returns the
original submission instead of issuing another model call. Host tools are marked unsafe to
replay: do not automatically repeat a write interrupted during execution. If the worker stops,
Electron reports the interruption and the next chat starts a fresh conversation. A tool that
already completed is not undone by Stop.

From the repository root:

- `npm --prefix packages/electron/assistant-worker test` checks worker startup, shutdown, named
  workflow isolation, private-channel streaming, and request deduplication after reopening.
- `npx vitest run packages/electron/src/main/{agent,models}.test.ts` checks the existing desktop
  settings and chat path, including daemon tool calls, Stop, and Clear.
