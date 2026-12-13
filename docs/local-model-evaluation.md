# Local tailoring model comparison

Keep `gemma3:4b` as the production default. The locally installed alternative, `qwen2.5:7b-instruct-q4_K_M`, produced concrete engineering examples but did not consistently preserve factual support. Neither model produced consistently acceptable letters.

## Method

Each model received the same frozen candidate evidence, opportunity data, prompts and output schema. Each ran four sequential requests in the order shown below. Both used a 4,096-token context, temperature 0.2, a 1,800-token output cap, a 180-second deadline and no retries. Each completed output received an independent structure and reference check and a qualitative review of its resume and letter against the source. Source inputs, raw outputs and individual claim reviews stay local.

## Results

Times are seconds. Wall time includes loading. Ollama reported each model absent before its first call and resident for its remaining three calls.

| Role and seed | Gemma wall / load | Gemma letter review | Qwen wall / load | Qwen letter review |
| --- | ---: | --- | ---: | --- |
| Amazon SWE, 101 | 90.4 / 7.41 | One strong engineering example. The second had little engineering relevance. | 104.0 / 3.68 | Two correctly attributed engineering examples, plus an unsupported employer characterization. |
| Microsoft PM, 101 | 70.5 / 0.02 | Two attributed examples, plus an unsupported employer priority. | 77.0 / 0.01 | Assigned a quantified accomplishment and related responsibilities to the wrong experience. Production validation accepted the letter. |
| Microsoft PM, 202 | 43.4 / 0.01 | Relevant prioritization example. Mislabeled an officer role as a project and inferred an unstated job requirement. | 46.0 / 0.01 | Two attributed examples with no unsupported factual claim identified. One connection to PM work was generic. |
| Amazon SWE, 202 | 31.5 / 0.05 | Two concrete engineering examples, plus an unsupported employer priority. | 53.8 / 0.01 | Two accurate examples. Assumed alignment with an unspecified mission and overstated role requirements. Dense prose. |

All eight requests completed. There were zero timeouts or transport failures. All eight met the JSON contract and used allowed IDs and skills. The generated resume entries retained source attribution. The letters contained no stray JSON, though repetitive phrasing and long sentences reduced readability. Manual review found consequential errors that the production validators accepted.

## Limits

- One profile, two sparse internship listings and two seeds per role give limited coverage. One diagnostic reviewer assessed factual support and writing quality. No independent second review was performed.
- A valid ID identifies an available entry. It cannot establish that a generated sentence belongs to it. Possessive-wording, copied-passage and punctuation checks can miss factual errors or reject defensible prose.
- Both models used the CPU. Ollama reported 100% CPU in its process listing, 4,096 tokens of context and zero GPU-resident bytes after each call. These runs provide no GPU performance comparison.
- Gemma ran while the Qwen weights were downloading. Prompt caching, output length and model residency also affect wall time. The first-call figures measure loading into Ollama with the model absent from its runner, without controlling the operating system's disk cache.
- The exact paired run requires the private frozen suite and the two installed model versions (digest prefixes `68ceab7e468a` and `845dbda0ea48`). Public documentation contains aggregate findings only.
