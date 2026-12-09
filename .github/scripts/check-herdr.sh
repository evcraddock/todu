#!/usr/bin/env bash
# Exercise the npm package against its published dependencies, not the desktop workspace.
set -euo pipefail
root=$(git rev-parse --show-toplevel)
ruby "$root/.github/scripts/herdr-scope-test.rb"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
# Validate workspace dependency resolution without installing workspace packages or running scripts.
lockcheck="$scratch/lockcheck"
mkdir -p "$lockcheck"
cp "$root/"{package.json,package-lock.json} "$lockcheck/"
for manifest in "$root"/packages/*/package.json; do
  workspace=$(basename "$(dirname "$manifest")")
  mkdir -p "$lockcheck/packages/$workspace"
  cp "$manifest" "$lockcheck/packages/$workspace/"
done
(cd "$lockcheck" && npm ci --dry-run --ignore-scripts --no-audit --no-fund --loglevel=error > /dev/null)
pkg="$scratch/packages/herdr-todu"
mkdir -p "$pkg"
cp "$root/biome.json" "$scratch/"
# Project references describe the monorepo, not the installed package's dependencies.
node -e 'const c=require(process.argv[1]); delete c.references; console.log(JSON.stringify(c))' "$root/tsconfig.json" > "$scratch/tsconfig.json"
cp -R "$root/packages/herdr-todu/"{src,mod,package.json,tsconfig.json} "$pkg/"
cd "$pkg"
tools=$(node -e 'const lock=require(process.argv[1]).packages; console.log(["@biomejs/biome","@types/node","typescript","vitest"].map(n=>n+"@"+lock["node_modules/"+n].version).join(" "))' "$root/package-lock.json")
# The tools are exact versions from the repository lockfile.
npm install --ignore-scripts --no-save --no-audit --no-fund $tools
(cd "$scratch" && "$pkg/node_modules/.bin/biome" check --error-on-warnings packages/herdr-todu/src)
npm run build
./node_modules/.bin/vitest run src
npm pack --dry-run
