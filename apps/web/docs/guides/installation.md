---
title: Installation
description: Install the Pixora alpha in a web project.
order: 1
---

Pixora 1.0 is in alpha. Its API can still change.

## Requirements

- Install PixiJS `^8.24.0` alongside Pixora. That range accepts PixiJS 8.24.0 and compatible later v8 releases.
- Use ES module imports. Your bundler or module setup must resolve package imports such as `pixora` and `pixi.js`. A static file server on its own does not resolve those imports.
- TypeScript is optional. Pixora ships JavaScript and TypeScript declarations.

## Install from npm

<span id="install-from-npm-after-publication"></span>

The current release on npm is `1.0.0-alpha.0`.

```sh
npm install pixora@next pixi.js@^8.24.0
```

You can use any package manager that installs npm packages. Use the same package names and versions with its install command.

Continue with [First game](../first-game/).
