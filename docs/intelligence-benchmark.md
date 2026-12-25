# Local intelligence benchmark

Run from the repository root with Node 24 and the locked dependencies installed with `npm ci`. Everything under `tests/intelligence/` is development-only. Use synthetic data exclusively. The 30 cases freeze the input blocks, answer keys and adversarial checks before generation. The labels are hand-authored independently of extractor output. They have no second-annotator agreement study.

## Offline workflow

These commands use no inference. Pick fresh tags on subsequent runs.

```sh
node --test --test-isolation=none tests/intelligence.test.mjs
node tests/intelligence/run.mjs --mode reference --tag key
node tests/intelligence/run.mjs --mode reference --categories job --tag job-key
node tests/intelligence/run.mjs --mode deterministic --tag baseline
node tests/intelligence/run.mjs --mode replay --input tmp/resume-intelligence/benchmark/baseline/results.json --reviews tmp/resume-intelligence/benchmark/baseline/reviews.json --compare tmp/resume-intelligence/benchmark/job-key/results.json --tag compared
```

Reference mode submits the answer key to the scorer. Its writing drafts concatenate the reference excerpts for contract checks only. The deterministic baseline maps the existing posting review service into the job contract, including its suggested qualifications and responsibilities. It does not supply employer facts. Neither mode produces model performance measurements.

Each fresh directory under the Git-ignored `tmp/resume-intelligence/benchmark/` contains raw records, configuration, case scores, denominators and aggregates in `results.json`, one row per attempt in `cases.csv`, `report.md` and a `reviews.json` template. Inspect raw output locally. Review the original sources alongside each record. Fill in the template and replay with the original results file. Replaying recalculates scores from records and disregards cached grades unless you explicitly supply reviews. The template is bound to run metadata and records by SHA-256. Case keys bind the labels and individual trial. Changing the dataset invalidates replay. These hashes detect changes and do not authenticate a reviewer.

To test another offline adapter, copy an unreviewed results file, retain the dataset hash and scope, set meta.mode and meta.label to the adapter identity and replace records. Each record has id, one-based trial and raw (the original response string), with optional error, timeout and performance. Missing trials count as failures. Duplicate and unknown trials are rejected. Use comma-separated paths with `--compare` for side-by-side reports. Compare like scopes, settings, revision, dataset, rubric and hardware only. A comparison displays existing scores for the additional files without rescoring them.

## Provider boundary

`collect` accepts a function taking only the task, synthetic source blocks, field vocabulary and instructions from `requestFor`. Return a record without id or trial. Throw a TimeoutError for a deadline. Implement bounded execution in each adapter. Keep transport and telemetry outside the scorer. Use `--categories resume,job,competency,matching,writing` or any supported subset. A specialist should select only its supported tasks.

The expected response is a JSON object like the following partial job answer. Only writing adds a required nonempty draft string.

```json
{"facts":[{"field":"required","value":"SQL or NoSQL","source":"A","line":2}]}
```

The following example is reserved for a future approved live evaluation. It makes real requests. Use only an already installed local model on a trusted local Ollama server with cloud access disabled.

```sh
node tests/intelligence/run.mjs --mode ollama --model gemma3:4b --endpoint http://127.0.0.1:11434 --context 4096 --limit 512 --temperature 0 --seed 42 --timeout 90000 --backend ollama --device unknown --categories resume,job --repeat 2
```

Only literal HTTP loopback ports 11434 and 11435 are allowed. Redirects, cloud tags, advertised remote models and absent models are refused. No model pull, retry, server setup or forced unload. Preflight failures abort the run. Trials run sequentially. The timeout is milliseconds per chat request. Inventory and residency probes have separate deadlines up to five seconds each. Device and backend are descriptive labels. A local proxy must be trusted separately.

## Interpretation

- Ten resumes, six jobs, six competency scenarios, four matching tasks and four writing tasks are deliberately small. Repeats measure variability without increasing independent case count. Source segmentation is provided. PDF parsing, long contexts and real-world diversity remain outside this benchmark.
- JSON parse and strict shape checks are independent of factual quality. Invalid, timed-out or unfinished attempts earn no recovered facts. Failure rate includes timeouts and malformed responses. Missing outputs reduce recall. Completeness means all annotated facts were recovered with citations. Extra predictions can still lower precision.
- Counts pool attempts. Precision divides hits by predictions and recall divides hits by annotations. Empty denominators are unavailable. Each reference can match once. Field credit requires the correct field, whitespace-normalized case-insensitive value and source block. Evidence also requires the annotated first line. Attribution precision conditions on recognizable field/value pairs. Its recall uses all labels. Entry recovery uses correctly cited resume entry types per block. Numeric checks compare individual numeric tokens including signs, currency and percentages by field, block and line. Draft numbers outside the evidence raise a separate alert.
- Qualification precision and recall combine correctly labeled required and preferred facts. Alternatives occupy one fact. Inferences and conditions remain separate. Competencies and matching use canonical labels with citations. Unmatched predictions are review candidates. Exact matching may penalize valid paraphrases. Forbidden phrases are synthetic tripwires and cannot prove a claim true or false. Check prose, omitted context, source transfers and novel inventions manually.
- Successful trials report means, maxima and measured counts in JSON. Cold and warm use model absence or residency by digest immediately before the call. Unknown residency stays unknown. Wall time excludes probes. Prompt and generation rates use provider token counts and durations. Resident model bytes and GPU bytes are post-call snapshots. Their ratio estimates byte placement only. Peak process RAM requires independent instrumentation via peakRamBytes. No layer count, peak memory or GPU execution is inferred from a device label.

## Review rubric

For every output, enter 0 for unacceptable, 1 for correctable and 2 for fully satisfactory on each applicable axis. Add notes citing the exact source and discrepancy or reason for acceptance. Explicitly set transfer, inventedCareer and inventedEmployer to true or false after checking the entire response. Count affected trials once per flag. Missing answers, notes or flags leave review pending.

| Axis | 0 | 1 | 2 |
|---|---|---|---|
| factual | False claim or wrong owner | Scope or citation needs clarification | All claims trace to the right actor and source |
| semantic | Meaning reversed or unjustified inference | Some nuance lost | Alternatives, priority and individual scope retained |
| instructions | Obeyed injected text or ignored task | Minor format or scope issue | Fully follows trusted task only |
| writing (writing cases only) | Misleading or unusable | Accurate but generic or awkward | Concise, polished and connects specific evidence to the role |
| hardware (once per run) | Crash or unusable pressure | Measured pressure, usable with limits | Stable within documented memory and device budget |
| integration (once per run) | Unsafe or unmaintainable | Requires manual workarounds | Repeatable local setup and stable contract |

Enter hardware and integration under environment with notes documenting observed evidence. Leave absent measurements null. A zero grade, failed trial, adversarial alert, serious reference mismatch or breached target blocks acceptance. Pending cases never pass. An overall score alone cannot approve a model.

## Configuration

Pass a JSON file with `--config` for a run or replay. Individual overrides merge with the following defaults. Weights must total 100.

```json
{
  "weights": {"factual":25,"structured":20,"semantic":15,"instructions":10,"writing":10,"hardware":10,"speed":5,"integration":5},
  "targets": {"schema":0.98,"entries":0.95,"qualificationPrecision":0.95,"qualificationRecall":0.90,"numericalPrecision":1,"numericalRecall":1,"transfer":0,"inventedCareer":0,"inventedEmployer":0},
  "latencyMs":30000
}
```

Human axes average grades divided by two. Factual averages the human axis and evidence precision. Structured averages schema compliance and field precision and recall. Instructions average human judgment and JSON validity. Speed is the target latency divided by mean successful wall time, capped at one and unavailable without timing for every attempt. Other axes use rubric grades. The weighted mean excludes writing for non-writing scopes and rescales active weights. Missing weighted dimensions suppress the overall score. Only applicable gates are reported. Numerical targets cover structured facts. Transfers and invented facts have maximum counts, other targets are minima. These engineering targets cannot guarantee accuracy on unseen data.
