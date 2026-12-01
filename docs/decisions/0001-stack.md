# Stack and bootstrap

The foundation uses Node 24.22.2 and npm 11.19.1, pinned in `.nvmrc` and `package.json`. Three.js 0.187.0 and Rapier 0.21.0 provide rendering and 3D physics; Vite 8.4.0 and TypeScript 6.0.3 build the application. Exact direct versions and the full dependency graph are recorded in `package.json` and `package-lock.json`. All physics fixtures in the current development checkout use Rapier's compatibility/WASM package.

`npm run check:foundation` verifies the currently implemented foundation and laboratory only. It is not the release `check` contract in the plan. The full release scripts, clean-install evidence, browser matrix, production asset validation, and gameplay gates remain outstanding.
