# Quadricochet

> [!IMPORTANT]
> LLM disclosure: This codebase was written with substantial help from large language models: AI coding agents working from the [`AGENTS.md`](AGENTS.md) brief in this repo.

**Latest release:** v<!-- version -->0.1.0<!-- /version --> · [Download](https://github.com/L-K-M/Quadricochet/releases/latest)

Quadricochet is a browser-delivered four-corner multiplayer pinball game: one shared 16:9 machine, real 3D rigid-body physics, four simultaneous local players, and a one-person practice mode. The first release runs as a static web build with no backend or network dependency after loading.

The implementation is in progress. [`PLAN.md`](PLAN.md) is the complete implementation specification and acceptance contract; it chooses TypeScript, Vite, Three.js, Rapier 3D WASM, Vitest and Playwright, with npm and a committed lockfile.

## Build, test and release

Once the implementation bootstrap has landed, use:

```sh
npm ci
scripts/build.sh
```

`scripts/build.sh` runs the project's typecheck, lint, tests and production build. `scripts/release.sh X.Y.Z --push` keeps the npm version and README marker in step, tags the release, and triggers the tag workflow that publishes the static web artifact.

## License

Quadricochet's own code, rules, documents and original game data are released into the public domain under the [Unlicense](LICENSE). Runtime dependencies, generated or authored production assets, and engine components keep their own licenses and notices; release artifacts must carry those notices.
