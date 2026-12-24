/** Run the assistant service behind a private parent/worker message channel. */
export function serveAssistant(channel, service) {
  let closed = false;
  const unsubscribe = channel.listen(async (message) => {
    if (closed || message?.type !== "request" || typeof message.id !== "string") return;
    try {
      if (message.method === "close") {
        closed = true;
        await service.close();
        channel.send({ type: "response", id: message.id, result: null });
      } else {
        const result = await service.request(message);
        channel.send({ type: "response", id: message.id, result });
      }
    } catch (error) {
      channel.send({
        type: "response",
        id: message.id,
        error: error instanceof Error ? error.message : "Assistant operation failed.",
      });
    } finally {
      if (closed && message.method === "close") unsubscribe();
    }
  });
  return async () => {
    if (closed) return;
    closed = true;
    unsubscribe();
    await service.close();
  };
}
