# Experimental job analysis

This development-only service has no UI or persistence integration. No posting,
profile, tracker, matching or tailoring code calls it. It uses the existing
loopback chat endpoint with the installed gemma3:4b, regardless of tailoring
model overrides. It does not download models. The runner prints source text
and evidence to stdout. Keep inputs and output outside Git.

## Running it

From the project root with the locked dependencies installed, supply UTF-8
plain text in a file. The first command only runs the existing deterministic
extractor. The second includes one real Ollama call. Ctrl+C requests cancellation.

```sh
node tests/jobAnalysisRunner.mjs path/to/job.txt
node tests/jobAnalysisRunner.mjs --live path/to/job.txt
node tests/jobAnalysisRunner.mjs --live --suite path/to/frozen-directory
```

The suite expects oneethos.txt, robinhood.txt, pinterest.txt and mozilla.txt.
Each consists of Greenhouse company_name, title, location.name and jobText(content)
joined with LF, no trailing newline. SHA-256 hashes guard the pre-annotated
source locations. The synthetic software and DevOps cases are inline. The suite
runs sequentially. A changed posting needs a new review and hash. Full third-party
postings and raw generations are not distributed. Single-file mode needs no suite.

## How to interpret the output

- A structured response must account for every retained passage. Each key includes
  its ordinal and opening words to help the model maintain its place. Labels refer
  to the entire passage. Short facts require a unique verbatim match within one
  retained passage. Polaris computes UTF-16 offsets in the original input.
- Only unreviewed Phase 1 data can be returned. Uncertain qualification labels
  and implied priorities are inferred. A qualification without explicit force
  in its own passage is treated as inferred even under a clear heading.
  Even an exact match does not prove a fact belongs in a particular category.
- Plain alternatives become one anyOf group. Examples and complicated lists stay
  together for review. One label per passage can miss mixed requirements or lose
  nuance. Splitting sentences, detecting overlays and filtering instructions are
  heuristic. Source text is untrusted even after validation. The model has no
  tools, credentials, candidate profile or write actions.
- review-required means the contract passed, without any guarantee of semantic
  coverage. partial means some facts were withheld. Neither is safe for automatic
  matching. A missing passage, invalid envelope, contradictory identity, truncation,
  cancellation, timeout or failed request returns no accepted analysis. The runner
  exits nonzero for a live result other than review-required. Its deterministic
  fallback is a separate comparison using the existing rules on the original
  text, not an AI completion or a merged output.
- Bounds per request are 32,000 source characters, 100 retained passages, 14,000
  UTF-8 bytes of numbered JSON, 8,192 tokens of context, 2,200 output tokens,
  180 seconds, seed 101 and temperature zero. Oversized inputs are not sliced.
  The byte limit is not a tokenizer. Unusually token-dense text can still hit
  the context limit. There are no automatic retries.

## Evaluation protocol

One reviewer annotated the following source units before inference. The
references are separate from model input. The public sources were
[OneEthos product management](https://job-boards.greenhouse.io/oneethos/jobs/4459298009),
[Robinhood finance](https://boards.greenhouse.io/robinhood/jobs/8430220),
[Pinterest UX research](https://boards.greenhouse.io/pinterest/jobs/8140217) and
[Mozilla data analytics](https://job-boards.greenhouse.io/mozilla/jobs/8324476).
Two authored notices cover software engineering and DevOps without standard
qualification headings. Automated fixtures also cover duties without requirements.

Count a hit once per correctly categorized reference unit overlapped by a
prediction. The units are six paired heading/description groups at OneEthos,
individual applicant bullets at Robinhood and Pinterest, separate clauses
within Mozilla's mixed technical bullet plus its other skill bullets, and
sentences in the authored notices. Treat stated applicant expectations as
required unless optionality is signaled. These are review judgments, not
employer-confirmed minimums. Assess eligibility and conditions separately.
A wrong priority counts as both an extra prediction and a miss. Count other
unmatched predictions as extras. A paragraph that covers several annotated
clauses can earn several hits. This measures source coverage, not extraction of
every concept. Review alternatives, incorrect categories and unsupported facts
separately. The sample is small and the same cases informed prompt development.

## Local runs

Ollama reported 100% CPU and 8,192 context tokens for gemma3:4b (68ceab7e468a).
Three controlled trials used the same six texts. They were sequential within
each trial, without automatic retries. Model loading is included in wall time.
The laptop was also used for development, so these are not benchmark timings.

| Earlier design | OneEthos | Robinhood | Pinterest | Mozilla | Software | DevOps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Numeric labels and model-selected fact references, seconds | 129.6 | 110.2 | 126.2 | 74.6 | 24.1 | 26.7 |
| Numeric labels and exact quote search, seconds | 119.6 | 91.8 | 57.5 | 47.0 | 12.4 | 13.6 |

All six first-trial responses had invalid or duplicate fact references
(21, 20, 20, 12, 2 and 2 respectively). The first trial returned no candidate
qualifications on three of the four public postings. The second trial labeled
every OneEthos and Robinhood passage as a qualification, including their
employer names. Neither version is used by the runner. The final version puts
the opening words back into each constrained label key. It requires complete
key coverage and validates unique excerpts against the original input.

During the final trial three calls timed out across Windows standby events:
OneEthos 1,005.3 s, Robinhood 550.1 s and Pinterest 2,605.5 s elapsed.
An abort timer cannot execute while the OS suspends the process. Those
durations are not active inference times. The three affected inputs were
submitted separately after resume. All timings below use completed calls
where available. No power settings or model settings were changed.

### Results with passage prefixes

These are live generations replayed through the final validator. All six
completed outputs were **partial**. No generation was accepted as complete.
The table scores retained claims for diagnosis only. Times include the local
HTTP round trip. Load time is reported by Ollama. Some earlier runs overlapped
local checks. CPU speed, standby and caching make timing comparisons approximate.

| Posting | Seconds / load ms | Required hits / extras / misses | Preferred hits / extras / misses | Validation issues |
| --- | ---: | ---: | ---: | ---: |
| OneEthos | 109.2 / 10 | 5 / 4 / 1 | 0 / 2 / 0 | 20 |
| Robinhood | 76.2 / 18 | 5 / 2 / 0 | 0 / 0 / 0 | 27 |
| Pinterest | 62.8 / 15 | 5 / 0 / 3 | 0 / 3 / 0 | 14 |
| Mozilla | 62.2 / 35 | 6 / 0 / 0 | 2 / 0 / 0 | 18 |
| Software | 19.3 / 12 | 0 / 0 / 2 | 0 / 0 / 1 | 5 |
| DevOps | 29.9 / 15 | 1 / 0 / 0 | 1 / 0 / 0 | 9 |

| Method | Required precision / recall | Preferred precision / recall | Annotated duties labeled as qualifications |
| --- | ---: | ---: | ---: |
| Existing rules | 22/25 (88%) / 22/28 (78.6%) | 1/1 (100%) / 1/4 (25%) | 0/28 |
| Partial AI output, automatic source overlap | 22/28 (78.6%) / 22/28 (78.6%) | 3/8 (37.5%) / 3/4 (75%) | 3/28 |
| Partial AI output, correcting one fragment | 21/28 (75%) / 21/28 (75%) | 3/8 (37.5%) / 3/4 (75%) | 3/28 |

The manual correction removes one hit credited to the fragment “You are”
in the OneEthos education group and counts it as an extra. These figures are
optimistic about semantic correctness. For example, coverage credits a cloud
requirement even when the model labeled it interpersonal. Issue counts include
discarded headings, invalid field types, missing or repeated quotes and
conflicting labels. They are not counts of hallucinations.

### Review findings

- OneEthos had no preferred group. The model inferred preferences for education
  and technical adaptability, misclassified three product duties, and treated
  schedule constraints as duties. It recognized the teamwork metaphor without
  suggesting a data platform. The database choice stayed inside a longer list
  without becoming a structured disjunction.
- Robinhood's five applicant bullets were recovered, plus two non-reference
  attributes from introductory copy. The model confused paid time off with a
  work condition and selected a benefit as a tool. The existing rules missed
  all five applicant bullets.
- Pinterest's programming-language options became one anyOf, but the model
  incorrectly demoted that group, communication and business analysis to
  preferred. It missed eligibility and mislabeled technical background as
  education. A proposed graduation date as an application deadline did not pass.
- Mozilla's two optional clauses were separated from required technical skills.
  The rules included both as required. The model also confused domain knowledge
  with an interpersonal skill and location with a company priority. Validation
  withheld the unsupported priority.
- The synthetic engineer's language choice, writing requirement and optional
  queueing experience became duties. The rules caught the writing and queueing
  clauses. The DevOps provider examples stayed one requirement with the wrong
  kind. Shift availability and the optional certificate were correctly separated.
  Rules missed the optional certificate. Only one of the three reviewed language
  or database choices became an anyOf. The deterministic format has no choice tree.
- No invented numeric experience threshold was observed in retained claims.
  Exact quotation did not prevent unsupported meanings. Unsupported placeholders,
  wrong-field metadata and combined invented strings were rejected. The validator
  includes conservative contextual checks for deadline, arrangement, employment
  and employer goals. They can miss unconventional wording. Do not use these
  partial results to change matching, tailor documents or assess a candidate.
