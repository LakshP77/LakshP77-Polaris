# Milestone 1 — Build and run Polaris in Linux

**Verified December 13, 2026.** Ubuntu built Polaris and served the production dashboard over Linux loopback. The HTML contained `Command Center`. Windows-hosted Ollama was unreachable from Ubuntu.

## Environment and checkout

PowerShell's `wsl.exe -l -v` showed Ubuntu running at version 2. Ubuntu 26.04.1 LTS reported kernel `6.18.58.1-microsoft-standard-WSL2`. The Windows tree was clean at `7f7a7e8`, including manual import `24b48fd`, local tailoring `e882093` and optional extraction `ad889ce`.

From the source repository directory in Ubuntu, the commands below created a separate checkout. The observed directory was `~/polaris-m1-EJj4ok/app`. Linux initially had no Node executable. The official Linux x64 Node archive passed the published SHA-256 check. Node and dependencies reside on the Linux filesystem.

```bash
set -e
d=$(mktemp -d ~/polaris-m1-XXXXXX)
echo $d
git clone --no-local -q . $d/app
cd $d/app
git rev-parse --short HEAD
cd "$d"
curl -fsSL --max-time 90 https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o sums
file=$(awk '/linux-x64.tar.xz$/ {print $2}' sums)
curl -fsSL --max-time 120 https://nodejs.org/dist/latest-v24.x/$file -o $file
grep -F $file sums | sha256sum -c
mkdir node
tar xf $file -C node --strip-components=1
export PATH=$d/node/bin:/usr/bin:/bin
cd app
node -v
npm -v
npm ci --no-audit --no-fund
```

Node v24.24.0 and npm 11.21.3 installed 365 packages. npm warned about install scripts for sharp and unrs-resolver. The PowerShell wrapper reported a stray carriage return after installation. The following checks ran successfully in Ubuntu using the installed dependencies.

## Production verification

```bash
cd ~/polaris-m1-EJj4ok/app || exit 1
export PATH=$HOME/polaris-m1-EJj4ok/node/bin:/usr/bin:/bin NEXT_TELEMETRY_DISABLED=1
node --test --test-isolation=none 'tests/*.test.mjs'
npm run lint
./node_modules/.bin/next typegen
./node_modules/.bin/tsc --noEmit
npm run build
git status --short
npm start -- --hostname 127.0.0.1 --port 3000
```

All 42 tests passed with zero skips. ESLint, route type generation and TypeScript exited successfully. Next.js 16.2.4 built all 15 pages with Turbopack. Git reported a clean Linux checkout after the build. The server reported ready in 83 ms.

```bash
curl -sS --max-time 10 -o ../dashboard.html -w 'dashboard %{http_code}\n' http://127.0.0.1:3000/dashboard
grep -o 'Command Center' ../dashboard.html | head -1
curl -sS --max-time 10 -H 'Content-Type: application/json' --data '{' -w ' API %{http_code}\n' http://127.0.0.1:3000/api/tailoring/generate
curl -sS --max-time 4 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:11434/api/tags
```

| Probe | Observed result |
| --- | --- |
| Ubuntu GET /dashboard | HTTP 200, HTML included Command Center |
| Ubuntu POST /api/tailoring/generate with malformed JSON | HTTP 400 with `{"error":"Invalid generation request."}`. This exercised request validation before inference. |
| Ubuntu GET /api/tags on port 11434 | curl error 7, connection refused |
| Windows `curl.exe --max-time 4 -sS -o NUL -w '%{http_code}' http://127.0.0.1:11434/api/tags` | HTTP 200 |

The app uses `http://127.0.0.1:11434/api/chat`. Ollama stayed loopback-only. No forwarding or firewall changes were made. The verified scope covers Linux testing, production build and HTTP serving. Linux model inference remains unverified.

## Milestone 2 — Build and test a Docker image

**Verified December 13, 2026.** Docker Engine 29.10.1 ran without sudo in Ubuntu WSL2 on linux/amd64. The image built successfully and both container HTTP checks passed.

The initial Windows-mounted build spent 369 seconds transferring context and was canceled. The successful build used a Linux-home archive of revision `7f7a7e8` with the working Dockerfile and .dockerignore. The first Linux-side attempt exposed a missing hook. Adding `!components/**/*.ts` to the allowlist included `useCareerProfile.ts` and resolved the module error.

The Dockerfile builds with Node 24 and runs Next.js as the unprivileged node user. The context allowlist excludes environment files, test fixtures, evaluation artifacts, local dependencies and build output. The build requires access to the base image, npm packages and Geist fonts.

### Docker verification

From the repository root in Ubuntu, with port 3001 and the container name available, the successful procedure was:

```sh
docker version --format '{{.Server.Version}} {{.Server.Os}}/{{.Server.Arch}}'
d=$(mktemp -d ~/polaris-docker-XXXXXX)
git archive HEAD | tar -x -C "$d"
cp Dockerfile .dockerignore "$d/"
cd "$d"
docker build -t polaris:m2 .
docker run -d --name polaris-m2 -p 127.0.0.1:3001:3000 polaris:m2
docker logs polaris-m2
docker port polaris-m2
curl -sS --max-time 10 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3001/dashboard
curl -i --max-time 10 -H 'Content-Type: application/json' --data '{' http://127.0.0.1:3001/api/tailoring/generate
```

Next.js built all 15 pages. Container `ccb9a9215bd9` reported ready in 90 ms. Docker showed `3000/tcp -> 127.0.0.1:3001`. Ubuntu received HTTP 200 for the container dashboard and HTTP 400 with `{"error":"Invalid generation request."}` for the malformed POST. The original dashboard on port 3000 returned HTTP 200 before and after startup. The invalid request stopped at validation. Ollama remains loopback-only and live inference is unverified.
