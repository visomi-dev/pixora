---
title: Agent skill
description: Give Claude Code or Codex guidance that matches your installed Pixora version.
order: 12
---

The Pixora skill guides a coding agent through setting up and building a web game. It covers game areas, scenes, objects, signals, and input, with examples and a browser checklist.

Requires a Pixora version later than `1.0.0-alpha.1`.

## Install for your project

After [installing Pixora](../installation/), run the commands for your agent from the project root. Copy the whole `pixora` folder so the agent can read its examples and supporting references.

### Claude Code

```sh
mkdir -p .claude/skills
cp -R node_modules/pixora/skills/pixora .claude/skills/
```

### Codex

```sh
mkdir -p .agents/skills
cp -R node_modules/pixora/skills/pixora .agents/skills/
```

Open the project in your agent and ask it to use the Pixora skill for your game task. For example, ask it to add a pause menu that works with pointer and keyboard input.

## Update after upgrading Pixora

Remove the old `pixora` skill folder from your agent's skills directory, then repeat the copy command. This keeps the skill and its references matched to the version installed in your game.
