# Milestone 1 — Build and run Polaris in Linux

**Unverified as of December 13, 2026.** The Windows host reported that WSL is not installed. The prerequisite is a working WSL2 installation with Ubuntu registered and listed as version 2 by `wsl.exe --list --verbose`. For a separately authorized setup, the installation command is `wsl.exe --install -d Ubuntu` from an elevated PowerShell session. This sprint stopped at the prerequisite check.

## Observed evidence

| Windows-side command or inspection | Result |
| --- | --- |
| `git status --short --branch` | Clean working tree on `master` at the start of inspection. |
| `git log -5 --oneline` | Confirmed the three feature commits in order: `24b48fd` manual import, `e882093` local tailoring, `ad889ce` experimental extraction (HEAD). |
| `wsl.exe --list --verbose`, `wsl.exe --status`, `wsl.exe --version` | Each returned “The Windows Subsystem for Linux is not installed.” No Ubuntu instance was available to test. |
| `git ls-files`, package scripts, lockfile, README and Next config | npm lockfile present. Scripts cover dev, build, start and lint. Tests use Node's test runner. No tracked container, Kubernetes, CI workflow or Terraform configuration found. |

## Linux verification still pending

Use an Ubuntu-side checkout under the Linux home directory and install dependencies there. The locked PDF library requires Node 22.13.0 or newer, and Next.js requires at least 20.9.0. Node 24 satisfies both and supports the test runner flags below. A clean build currently fetches Geist fonts through `next/font/google`.

The following commands are the pending procedure. None ran in Linux during this inspection.

```sh
npm ci
node --test --test-isolation=none 'tests/*.test.mjs'
npm run lint
./node_modules/.bin/next typegen
./node_modules/.bin/tsc --noEmit
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```

From a second Ubuntu shell, inspect the dashboard response for HTTP 200 and rendered Command Center content. The tailoring route should reject malformed JSON with HTTP 400 before inference. The final probe checks Linux-to-Windows Ollama reachability separately.

```sh
curl -i http://127.0.0.1:3000/dashboard
curl -i -H 'Content-Type: application/json' --data '{' http://127.0.0.1:3000/api/tailoring/generate
curl --max-time 5 -i http://127.0.0.1:11434/api/tags
```

The application targets `http://127.0.0.1:11434/api/chat` and defaults to `gemma3:4b`. Linux reachability of the Windows service is unknown. A Windows-side response would not establish that the Ubuntu app can reach it. No binding, forwarding or firewall change was made. This inspection provides no evidence for a resume claim that Polaris builds, serves pages or runs inference in Linux.
