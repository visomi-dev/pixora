---
title: Installation
description: Install the Pixora alpha in a web project.
order: 1
---

Pixora 1.0 alpha is not on npm yet. The versions currently on npm are older and use a different API, so these guides do not work with them. To use the alpha today, [build a local tarball](../../contributing/#build-a-local-tarball) and install it in your project.

## Requirements

- Install PixiJS `^8.24.0` alongside Pixora. That range accepts PixiJS 8.24.0 and compatible later v8 releases.
- Use ES module imports. Your bundler or module setup must resolve package imports such as `pixora` and `pixi.js`. A static file server on its own does not resolve those imports.
- TypeScript is optional. Pixora ships JavaScript and TypeScript declarations.

## Install from npm after publication

Once the alpha is published, run this command in your web project:

```sh
npm install pixora@next pixi.js@^8.24.0
```

You can use any package manager that installs npm packages. Use the same package names and versions with its install command.

Continue with [First game](../first-game/).
