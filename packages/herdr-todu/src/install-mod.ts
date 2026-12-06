import { copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const owner = "@todu/herdr-todu\n";
const marker = ".todu-npm-install";
const assets = ["context.js", "main.js", "mod.json"] as const;

export async function installMod(
  home = process.env.HERDR_APP_HOME || join(homedir(), ".config/herdr-app"),
) {
  const mods = resolve(home, "mods");
  const target = join(mods, "herdr-todu");
  await mkdir(mods, { recursive: true });
  const stage = await mkdtemp(join(resolve(home), ".herdr-todu-"));
  try {
    for (const file of assets)
      await copyFile(new URL(`../mod/${file}`, import.meta.url), join(stage, file));
    const runtime = {
      node: process.execPath,
      helper: fileURLToPath(new URL("./index.js", import.meta.url)),
    };
    await writeFile(
      join(stage, "runtime.js"),
      `export const localRuntime = ${JSON.stringify(runtime)};\n`,
    );
    await writeFile(join(stage, marker), owner);
    const stat = await lstat(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (!stat) {
      await rename(stage, target);
    } else {
      if (
        !stat.isDirectory() ||
        (await readFile(join(target, marker), "utf8").catch(() => null)) !== owner
      )
        throw new Error(`Not replacing an unmanaged mod at ${target}. Move it aside first.`);
      // Replace only our own files. Herdr may keep its own files here too.
      for (const file of ["runtime.js", ...assets])
        await rename(join(stage, file), join(target, file));
    }
    return target;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
