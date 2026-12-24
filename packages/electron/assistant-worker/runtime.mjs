import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import { openNodeSqliteDatabase } from "@earendil-works/chord/sqlite/node";
import { Harness, createRegistry } from "@earendil-works/pi-durable";
import { SqliteStorage } from "@earendil-works/pi-durable/storage/sqlite";

export async function openRuntime({ directory, models, registry = createRegistry() }) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const database = await openNodeSqliteDatabase(join(directory, "conversations.sqlite"));
  let harness;
  try {
    const storage = await SqliteStorage.open(database);
    harness = await Harness.open(storage, { models, registry }, context);
  } catch (error) {
    await database.close();
    throw error;
  }
  return {
    harness,
    async createConversation({ model, instructions, extensions = [] }) {
      if (!models.getModel(model.provider, model.modelId)) {
        throw new Error("The selected model is unavailable. Choose an available model in Settings.");
      }
      return harness.createConversation(
        { ownership: { kind: "ownerless" }, agent: { model, instructions, extensions } },
        context,
      );
    },
    async close() {
      await harness.close(context);
    },
  };
}
