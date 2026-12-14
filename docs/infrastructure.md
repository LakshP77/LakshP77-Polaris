# Polaris infrastructure

## Isolated deployment walkthrough

Use a fresh Bash shell in a clean Linux checkout of `infra/local-deployment-ci`. Run the blocks in order in that shell. The historical milestone notes below contain fixed resource names and past ports. Use this walkthrough for a new deployment.

Prerequisites are Git, curl, Python 3, standard GNU utilities, a local Linux Docker daemon accessible without sudo, kind, kubectl and Terraform 1.17.x. Node 24 and npm are needed for host-side CI checks. Allow downloads from npm, Google Fonts, container registries and the Terraform provider registry. No application secrets, resume files or Ollama server are required. Live Ollama inference in containers remains unverified.

### Docker and cluster isolation

The script creates a private directory outside Git and a unique Docker tag and container. Expect HTTP 200 for the dashboard and 400 for malformed JSON. Docker picks an unused loopback port. The same image is loaded directly into a new single-node kind cluster. The kubeconfig is isolated from your normal context. Stop on any failed check, name collision or API mismatch. Never substitute an existing cluster name.

```bash
set -euo pipefail
umask 077
lab=$(mktemp -d ~/polaris-check-XXXXXX)
echo "$lab"
name=$(basename "$lab" | tr '[:upper:]' '[:lower:]')
image="$name:local"
export KUBECONFIG="$lab/config"
test "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" = unix:///var/run/docker.sock
clusters=$(kind get clusters)
if grep -Fxq "$name" <<< "$clusters"; then exit 1; fi
docker build -t "$image" .
docker run --rm -d --name "$name" -p 127.0.0.1::3000 "$image"
addr=$(docker port "$name" 3000/tcp)
echo "$addr"
sleep 2
curl -fsS -o /dev/null -w '%{http_code}\n' "http://$addr/dashboard"
curl -sS -H 'Content-Type: application/json' --data '{' -w ' %{http_code}\n' "http://$addr/api/tailoring/generate"
kind create cluster --name "$name" --wait 120s
kind load docker-image "$image" --name "$name"
ctx="kind-$name"
k() { kubectl --kubeconfig "$KUBECONFIG" --context "$ctx" "$@"; }
api=$(k config view --minify -o jsonpath='{.clusters[0].cluster.server}')
echo "$ctx $api"
[[ $api == https://127.0.0.1:* ]]
test "$api" = "https://$(docker port "$name-control-plane" 6443/tcp)"
test "$(k get nodes -o name)" = "node/$name-control-plane"
```

### Manifest deployment and recovery

Only the disposable cluster's default namespace is targeted here. Use a copy of the manifest with the rehearsal image. Check for two Ready pods and two endpoints marked true. The temporary probe calls the Service by DNS. Compare UIDs before and after deleting one pod. Expect a replacement UID and HTTP 200 from both probes. These samples cannot establish continuous availability.

```bash
m() { k -n default "$@"; }
test -z "$(m get deployment/polaris service/polaris --ignore-not-found -o name)"
sed "s|polaris:m2|$image|" k8s/polaris.yaml > "$lab/app.yaml"
m apply -f "$lab/app.yaml"
ready() { m rollout status deployment/polaris --timeout=120s; }
ready
m scale deployment/polaris --current-replicas=1 --replicas=2
ready
m get pods -l app=polaris
m get endpointslice -l kubernetes.io/service-name=polaris -o jsonpath='{range .items[*].endpoints[*]}{.targetRef.name}{" "}{.conditions.ready}{"\n"}{end}'
probe() {
  m run probe --image="$image" --image-pull-policy=Never --restart=Never --rm -i --command -- node -e 'fetch("http://polaris.default.svc.cluster.local/dashboard").then(r=>{console.log(r.status);process.exitCode=Number(r.status!==200)})' </dev/null
}
probe
victim=$(m get pods -l app=polaris -o jsonpath='{.items[0].metadata.name}')
uids() { m get pods -l app=polaris -o 'custom-columns=NAME:.metadata.name,UID:.metadata.uid,READY:.status.containerStatuses[0].ready'; }
uids
m delete pod "$victim"
ready
uids
probe
m scale deployment/polaris --current-replicas=2 --replicas=1
ready
```

### Independent Terraform deployment

The checked-in configuration defaults to the original kind-polaris cluster. Run Terraform only in the temporary copy below. It substitutes the disposable context, absolute kubeconfig path and image tag and uses its own state. Stop if polaris-terraform already exists. Keep the same lab directory and state until cleanup.

```bash
test -z "$(k get namespace polaris-terraform --ignore-not-found -o name)"
mkdir "$lab/tf"
cp terraform/.terraform.lock.hcl "$lab/tf/"
sed -e "s|~/.kube/polaris-kind.yaml|$KUBECONFIG|" -e "s|kind-polaris|$ctx|" -e "s|polaris:ci-patched|$image|" terraform/main.tf > "$lab/tf/main.tf"
tf() { terraform -chdir="$lab/tf" "$@"; }
tf fmt -check
tf init -lockfile=readonly -input=false
tf validate
tf plan -out=create.tfplan
```

Review the plan before continuing. Require exactly three creates, the polaris-terraform namespace plus its polaris Deployment and ClusterIP Service. Reject any updates, deletions or other targets. The temporary Service forward uses a free localhost port. Expect HTTP 200 and no changes in the follow-up plan.

```bash
tf apply create.tfplan
k -n polaris-terraform wait --for=condition=Ready pod -l app=polaris --timeout=90s
k -n polaris-terraform port-forward --address 127.0.0.1 service/polaris :80 > "$lab/forward.log" &
forward=$!
sleep 2
cat "$lab/forward.log"
addr=$(awk '/Forwarding from/ {print $3; exit}' "$lab/forward.log")
[[ $addr == 127.0.0.1:* ]]
curl -fsS --max-time 10 -o /dev/null -w '%{http_code}\n' "http://$addr/dashboard"
kill "$forward"
tf plan -detailed-exitcode
tf plan -destroy -out=destroy.tfplan
```

### Cleanup

Read the destroy plan and check that it removes only those three Terraform resources. Deleting a namespace removes everything inside it. Stop if anyone has added workloads. The default-namespace Deployment should still be Ready after Terraform cleanup. Deleting this disposable cluster then removes the manifest deployment. Finally stop the standalone Docker container and remove its temporary tag.

```bash
tf apply destroy.tfplan
test -z "$(k get namespace polaris-terraform --ignore-not-found -o name)"
k -n default get deployment polaris
kind delete cluster --name "$name"
docker stop "$name"
docker image rm "$image"
kind get clusters
```

Close the dedicated shell to discard its environment. The private lab directory can contain kubeconfig credentials, plans and state backups. Keep it outside Git and dispose of it securely after confirming cleanup.

### Milestone 7 rehearsal

A clean Ubuntu WSL2 clone of `0267480` received the pending Terraform configuration, lockfile and ignore rules. These files were unavailable in the published revision alone. The Docker build reused local cache. The standalone container returned 200 and 400 on port 53947. The isolated cluster reached two Ready endpoints. A new UID replaced the deleted pod, both DNS probes passed and the Deployment returned to one replica. Terraform initialized with the read-only lockfile, validated, created three resources and returned HTTP 200 on port 39099. The follow-up plan found no drift. Destroy removed three resources and the manifest Deployment remained 1/1 Ready. Cleanup removed the disposable cluster, container and tag. The original polaris cluster remained listed.

The rehearsal used separate shell invocations with the same lab variables and a machine-readable plan review. It did not repeat the continuous recovery sampling, run live inference or trigger another GitHub workflow. [Polaris CI run #1](https://github.com/LakshP77/LakshP77-Polaris/actions/runs/49184798006) verified the application checks at `0267480`. It did not test Docker, Kubernetes or Terraform.

## Historical evidence

## Milestone 1 — Build and run Polaris in Linux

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

## Milestone 3 — Local Kubernetes deployment

**Verified December 13, 2026.** Ubuntu WSL2 ran kind v0.33.0 with Kubernetes v1.37.0. Docker used the local Unix socket `unix:///var/run/docker.sock`. The dedicated cluster started with one node, `polaris-control-plane`. Before deployment, the context was `kind-polaris` and its API endpoint `https://127.0.0.1:35101` matched the local container's published port for 6443/tcp.

### Cluster creation and local verification

From the repository root in Ubuntu, the following commands created the cluster using a dedicated kubeconfig.

```sh
kind version
kind get clusters
docker context inspect --format '{{.Endpoints.docker.Host}}'
docker image inspect polaris:m2 --format '{{.Id}}'
mkdir -p ~/.kube
export KUBECONFIG="$HOME/.kube/polaris-kind.yaml"
kind create cluster --name polaris --wait 120s
kind get nodes --name polaris
kubectl config current-context
kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'
docker port polaris-control-plane 6443/tcp
```

### Deployment and Service verification

The local image (ID prefix `sha256:bb1786735b2f`) was loaded directly into kind without a registry push. The manifest specifies one replica, imagePullPolicy Never and an HTTP readiness probe on /dashboard.

```sh
kind load docker-image polaris:m2 --name polaris
kubectl --context kind-polaris apply -f k8s/polaris.yaml
kubectl --context kind-polaris rollout status deployment/polaris --timeout=120s
kubectl --context kind-polaris wait --for=condition=Ready pod -l app=polaris --timeout=120s
kubectl get pods,svc -o wide
```

Rollout succeeded. Pod `polaris-b96c5d57d-6nplc` was Running and 1/1 Ready with zero restarts. Service `polaris` received ClusterIP `10.96.109.134` on port 80.

The forward lasts while kubectl runs. To restart it in Ubuntu, run the following in a dedicated shell.

```sh
export KUBECONFIG="$HOME/.kube/polaris-kind.yaml"
kubectl --context kind-polaris port-forward --address 127.0.0.1 service/polaris 3002:80
```

Ubuntu and Windows both returned HTTP 200 for `http://127.0.0.1:3002/dashboard`. The Ubuntu response contained `Command Center`. Repeat the check in another Ubuntu shell with `curl -fsS --max-time 10 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3002/dashboard`.

The forward targets the Service's selected pod on port 3000. Host ports 3000 and 3001 were left alone. Ollama remains loopback-only and live inference is unverified. Scaling, pod recovery and in-cluster networking are covered in milestone 4.

## Milestone 4 — Scaling, Service DNS and pod replacement

**Verified on local kind.** The API address matched the Docker mapping for polaris-control-plane at 127.0.0.1:35101. All kubectl commands used the following Ubuntu shell function.

```bash
export KUBECONFIG="$HOME/.kube/polaris-kind.yaml"
k() { kubectl --context kind-polaris --namespace default "$@"; }
k config view --minify -o jsonpath='{.clusters[0].cluster.server}'
docker port polaris-control-plane 6443/tcp
k scale deployment/polaris --current-replicas=1 --replicas=2
k rollout status deployment/polaris --timeout=90s
k wait --for=condition=Ready pod -l app=polaris --timeout=60s
k run polaris-m4-probe --image=polaris:m2 --image-pull-policy=Never --restart=Never --command -- sleep 1800
k wait --for=condition=Ready pod/polaris-m4-probe --timeout=60s
pods() { k get pods -l app=polaris -o 'custom-columns=NAME:.metadata.name,UID:.metadata.uid,READY:.status.containerStatuses[0].ready'; }
endpoints() { k get endpointslice -l kubernetes.io/service-name=polaris -o jsonpath='{range .items[*].endpoints[*]}{.targetRef.name}{" "}{.conditions.ready}{"\n"}{end}'; }
pods
endpoints
k exec polaris-m4-probe -- node -e 'fetch("http://polaris.default.svc.cluster.local/dashboard").then(async r=>console.log(r.status,(await r.text()).includes("Command Center")))'
```

Both pods were Ready and both appeared as Ready endpoints for ClusterIP 10.96.109.134. The probe returned HTTP 200 and found Command Center through Service DNS.

| Pod | UID | Observation |
| --- | --- | --- |
| polaris-b96c5d57d-6nplc | fc4f84c3-aa3e-4b86-b86d-0fe3b14da633 | Original, retained |
| polaris-b96c5d57d-nq6n7 | bd433ac9-7e3a-4257-a420-6f6f70fc9e62 | Added during scale-up, deliberately deleted |
| polaris-b96c5d57d-d75p5 | 8e6bf638-d17f-463f-8127-d6af84dc92b6 | Replacement, Ready and listed alongside the original in EndpointSlice |

### Recovery sampling and cleanup

The commands below use the pod name from this run. On a repeat run, identify the newly added pod with `pods` before deleting it.

```bash
log=$(mktemp)
k exec polaris-m4-probe -- node -e '
(async () => {
  for (let i = 0; i < 32; i++) {
    const start = Date.now()
    try {
      const r = await fetch("http://polaris.default.svc.cluster.local/dashboard", {
        headers: {Connection: "close"}, signal: AbortSignal.timeout(2000)
      })
      console.log(start, r.status, (await r.text()).includes("Command Center"))
    } catch (e) { console.log(start, e.cause?.code || e.name) }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
})()' > "$log" </dev/null &
pid=$!
sleep 1
test -s "$log" || exit 1
k delete pod polaris-b96c5d57d-nq6n7 --wait=false
# Poll during replacement until the old pod is gone and both replicas are Ready.
k get deploy polaris -o jsonpath='{.status.readyReplicas}'
k rollout status deployment/polaris --timeout=60s
pods
endpoints
wait "$pid"
wc -l "$log"
grep -v ' 200 true$' "$log" || true
k exec polaris-m4-probe -- node -e 'fetch("http://polaris.default.svc.cluster.local/dashboard").then(r=>console.log(r.status))'
k delete pod polaris-m4-probe --grace-period=1 --timeout=60s
k scale deployment/polaris --current-replicas=2 --replicas=1
k rollout status deployment/polaris --timeout=60s
k get deployment polaris
k get pods -o wide
endpoints
curl -fsS --max-time 6 -o /dev/null -w 'dashboard %{http_code}\n' http://127.0.0.1:3002/dashboard
```

Ready replica polls returned 1, 1, then 2. All 32 requests over 8.15 seconds returned HTTP 200 with Command Center. The separate post-recovery request also returned 200. No failures were observed. Sampling cannot establish zero downtime or show which backend served each request.

After scale-down the departing replacement briefly showed Error, then disappeared. The final check showed only the original pod Running, 1/1 Ready with zero restarts, one Ready endpoint and no probe pod. The existing forward returned HTTP 200 twice without a restart. Ports 3000 and 3001 and Ollama's loopback binding were left alone.

## Milestone 5 — GitHub Actions CI

**Verified.** [Polaris CI run #1](https://github.com/LakshP77/LakshP77-Polaris/actions/runs/49184798006) completed successfully on the push of `0267480e59851a107567160ff89358333c548699` to `infra/local-deployment-ci`. GitHub Actions passed dependency installation, automated tests, lint, route type generation, TypeScript and the production build.

The repository had no existing workflow. The package scripts provide lint and build. The workflow uses Node 24 on ubuntu-latest, npm caching keyed by package-lock.json and read-only repository access. Pushes and pull requests trigger checks. Once the workflow is on the default branch, select Actions → Polaris CI → Run workflow to trigger it manually.

### Local rehearsal

Ubuntu WSL2 ran the workflow's shell commands against a clean archive of `7f7a7e8` plus the workflow file, with a fresh home directory, Node v24.24.0, npm 11.21.3, `CI=true` and `NEXT_TELEMETRY_DISABLED=1`. The tests use synthetic fixtures and mocked provider responses. No local secrets, private fixtures or Ollama service are required. Installation and the existing Google Fonts build step require network access.

```sh
npm ci
node --test --test-isolation=none tests/*.test.mjs
npm run lint
./node_modules/.bin/next typegen
./node_modules/.bin/tsc --noEmit
npm run build
```

Installation added 365 packages. All 42 tests passed with zero skips. ESLint, route type generation and TypeScript passed. Next.js 16.2.4 generated all 15 pages. That initial audit reported 19 vulnerabilities. After the dependency updates in `0267480`, the full audit reported 14 findings with zero critical, and the production audit reported one high and one moderate. These are historical counts.

## Milestone 6 — Terraform deployment on local kind

**Verified.** Ubuntu WSL2 ran Terraform 1.17.1 with the signed HashiCorp Kubernetes provider 3.6.0. The explicit context `kind-polaris` pointed to https://127.0.0.1:35101, matching the local kind control-plane port. The namespace was absent before apply.

The original deployment uses a separate Ubuntu working directory with local state. Use its existing state for any follow-up plan. Keep the generated provider lockfile in Git and keep credentials, state and saved plans outside Git.

From the repository root in Ubuntu, the following checks passed.

```sh
export KUBECONFIG="$HOME/.kube/polaris-kind.yaml"
k() { kubectl --context kind-polaris -n polaris-terraform "$@"; }
k config view --minify -o jsonpath='{.clusters[0].cluster.server}'
docker port polaris-control-plane 6443/tcp
src=$PWD
cd "${ORIGINAL_TF_DIR:?Set this to the original state directory}"
cp "$src/terraform/main.tf" .
terraform fmt -check
terraform init -input=false
cp .terraform.lock.hcl "$src/terraform/"
terraform validate
terraform plan -input=false -out=review.tfplan
terraform show -json review.tfplan
sha256sum review.tfplan
```

Review of all three planned actions confirmed only creation of namespace `polaris-terraform`, Deployment `polaris` and ClusterIP Service `polaris` inside it. The saved plan checksum and local API address were checked again before apply.

```sh
kind load docker-image polaris:ci-patched --name polaris
terraform apply -input=false review.tfplan
k wait --for=condition=Ready pod -l app=polaris --timeout=90s
k get pod,deploy,svc -o wide
k port-forward --address 127.0.0.1 service/polaris 3003:80 &
pid=$!
sleep 2
curl -fsS --max-time 10 -o dashboard.html -w '%{http_code}\n' http://127.0.0.1:3003/dashboard
grep -o 'Command Center' dashboard.html | head -1
kill "$pid"
terraform plan -input=false -detailed-exitcode
```

Apply added three resources with zero changes and zero destroys. Pod `polaris-79c54948d9-qvl5s` was Running and 1/1 Ready with zero restarts. The Service at 10.96.209.93:80 forwarded to the pod on port 3000. The dashboard returned HTTP 200 with Command Center. The temporary forward was stopped and the deployment remains running. The follow-up plan exited 0 with no differences. Existing host ports 3000–3002 and the original deployment were left alone. No cloud resources were provisioned.
