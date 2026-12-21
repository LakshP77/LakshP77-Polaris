# Qualification comparison

Call `compareQualifications(analysis, profile)` in
`services/opportunities/qualificationComparison.ts` with a validated Phase 1
JobAnalysis. The service reads its arguments only. It never calls an extractor,
network, matcher or browser store. The existing UI still uses the v1 matcher.

For v1 data call `postingAnalysis(posting, optionalExtraction)` first. The adapter
uses the saved user-entered required skills, deduplicated without regard to case.
It retains the edited suggestion fields when available, otherwise using the
provided deterministic extraction or the deterministic extractor. A composite
source snapshot records the description followed by labeled fields so a manual
correction is never presented as a quote from the original posting. A simple
two-way "or" within one confirmed skill becomes one choice. Separate flat tags
cannot reliably reconstruct the original logic. For more complex choices, pass
reviewed groups directly. Suggestions are never promoted by this adapter.
Neither the experimental analyzer nor its output is used in production.

## Counting and interpretation

- Invalid Phase 1 structures throw before counting. A valid but ambiguous term,
  unsupported category or absent profile calls for clarification. A profile
  without a matching entry shows a gap in recorded evidence only.
- Count one confirmed top-level group in its declared required or preferred
  bucket. The numerator is fully supported groups. The denominator includes
  supported, partial, missing and uncertain groups. A partial match contributes
  zero full matches and remains visible separately. Zero total means no
  confirmed requirements to assess. Counts express evidence coverage only.
- Unspecified priority needs review. Rejected claims are ignored. Unreviewed
  suggestions remain separate. Eligibility and work conditions are marked
  not applicable to career coverage and require direct verification. A mixed
  condition/skill tree is set aside whole to preserve its logical meaning.
- Every child of allOf must pass. One supported anyOf branch suffices. In an
  unsatisfied tree, some evidence means partial. Otherwise an uncertain child
  needs clarification, and a tree with no evidence or uncertainty is missing.
  Inspect children to see which branch supplied which evidence. Matching
  separate skills does not prove their joint use on the same assignment.

## Evidence policy

Use trimmed case-insensitive NFC text with collapsed whitespace. Keep punctuation
and boundaries significant. PostgreSQL, SQLite and MySQL can support SQL in that
direction only. They do not establish every SQL dialect or depth of proficiency.
No title, interest, raw import or target role implies a skill. Exact skill tags
are self-reported evidence. Research uses the originating experience or project.
A prose action mentioning a term is at most a partial lead and can still be
ambiguous. Titles only count directly for exact experience requirements.
Standalone skills, leadership or projects cannot establish formal employment.
A recognized duration threshold remains partial at best. Dates are not summed.
Education text does not independently verify graduation. Only an exact recorded
credential in the optional certifications list supports certification. Current
saved profiles have no dedicated credential field.

Resume keywords use the candidate's evidenced wording. Highlights rank entries
by distinct confirmed parent groups with direct or defined related evidence,
including supported components of partial groups. Ties share first place.
References keep the source namespace, entry ID, field and verbatim value.
A project and experience with the same numeric ID remain distinct.

## Example from the OneEthos product management internship

A local comparison used the frozen Greenhouse snapshot from the Phase 2 suite,
with six manually reviewed groups and one separately reviewed schedule condition.
This is a subset, not a claim about the entire job or a real applicant.
The synthetic Library dashboard project lists PostgreSQL, HTML and Git, and
mentions building filters with JavaScript. A Club coordinator leadership entry
lists teamwork.

| Reviewed requirement | Outcome | Evidence or gap |
| --- | --- | --- |
| Git | Supported | Library dashboard skill |
| SQL or NoSQL | Supported | Library dashboard lists PostgreSQL |
| Teamwork | Supported | Club coordinator skill |
| HTML and CSS | Partial | Library dashboard lists HTML only |
| JavaScript | Partial | Library dashboard description, “Built filters with JavaScript.” |
| TypeScript | Not demonstrated | No matching profile entry |

Required coverage is 3 of 6, with 2 partial, 1 missing and 0 uncertain. There
were no confirmed preferred qualifications. The 20-hour workweek needs direct
confirmation. The adapter also retained 15 suggestion lines outside the counts.
Emphasize the dashboard project for its three evidenced components. Attribute
teamwork to the club entry. Verify CSS and TypeScript before adding either.
