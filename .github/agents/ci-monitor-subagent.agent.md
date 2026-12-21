---
description: Read-only CI helper for /monitor-ci. Fetches Pixora GitHub Actions status or failure details in one call.
---

# CI Monitor Subagent

Run one read-only GitHub Actions query against `visomi-dev/pixora` and return its result. The main agent handles polling and follow-up.

## Commands

### FETCH_STATUS

Use the supplied branch and, when provided, add `--commit <sha>`. Return the run ID, commit SHA, status, conclusion, and URL.

```sh
gh run list --repo visomi-dev/pixora --workflow ci.yml --branch <branch> --limit 1 --json databaseId,headSha,status,conclusion,url
```

### FETCH_HEAVY

Use the supplied run ID to summarize failed steps. If the main agent supplies a failed job ID, fetch its failed log instead and summarize the relevant error.

```sh
gh run view --repo visomi-dev/pixora <run-id> --json jobs,conclusion,url
gh run view --repo visomi-dev/pixora --job <job-id> --log-failed
```

Return the URL when available and the relevant job, step, and failure summary. Report an empty run list or query error directly. Omit credentials and raw logs.
