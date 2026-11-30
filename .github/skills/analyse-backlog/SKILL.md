---
name: analyse-backlog
description: Analyses the whole backlog of user stories to show how they relate. Reports the build order and blockers from the declared dependencies, then reads every story to find undeclared relations (stories that touch the same entity, endpoint or screen), conflicting acceptance criteria, missing prerequisites and knowledge gaps, and proposes depends-on changes for a person to accept. Use on a maintenance branch (stories/...) when the user asks which stories are related, what blocks what, what to build next, or to check the backlog before work starts.
---

# Analyse the backlog

Two hundred stories written by several people will overlap, contradict each other and depend on things nobody wrote down. Found now, each of those costs a line in a story file. Found during the build, it costs a rewrite. This skill finds them. It decides nothing: the story owner accepts or rejects each proposal.

## 1. Start from what is declared

Run:

```
node harness/check.mjs backlog
```

It prints the stories that can start now, the blocked stories and what blocks each, a build order, and any `STORY_DEPENDS` finding (a dependency on a missing story, on itself, or in a circle). Report that output first. It is computed from the `depends-on` fields and is exact. Everything below is your reading and can be wrong, so label it as a proposal.

## 2. Read every story

Read all files in `knowledge/user-stories/` (not `README.md`, not names starting `_`), in batches if there are many. For each story note:

- the entities in `entities`, and which columns the acceptance criteria (ACs) write and which they only read;
- each route and verb, screen, message or rule the ACs name;
- what the ACs assume already exists ("given an open case", "given a signed-in caseworker").

Read `knowledge/data-model/`, `knowledge/design/` and `knowledge/ui-ux/` for the names you meet.

## 3. Find the relations

| Look for | Why it matters | Example |
|----------|----------------|---------|
| **Missing dependency.** Story B's "given" needs something only story A creates, and B does not list A. | B would be planned against behaviour that is not there. | B closes a case; A opens one; `depends-on` of B is empty. |
| **Shared surface.** Two stories change the same endpoint, screen, table or business rule. | They will collide in code, and the second must build on the first. | Two stories add fields to the same form. |
| **Conflict.** Two ACs state different results for the same situation, or one story builds what another's "Out of scope" excludes for good. | Both cannot be true; a person must choose. | One story returns 404 for a closed case, another returns 409. |
| **Missing prerequisite.** Several stories assume something no story builds (sign-in, a lookup table, a scaffold). | A technical task (`T-<n>`) is missing from the backlog. | Five stories say "given a caseworker" and no story builds sign-in. |
| **Knowledge gap.** A story needs an entity, column, component or screen that is not in `knowledge/`. | The story cannot become `ready`. | An AC sets a priority; the data model has no such column. |
| **Unneeded dependency.** A declared dependency that nothing in the ACs needs. | It blocks work for no reason. | B lists A, but no AC of B uses anything A builds. |

Quote the AC ids on both sides for every finding. Do not report a relation you cannot point to in the text.

## 4. Report

```
Backlog analysis: <n> stories (<draft> draft, <ready> ready, <done> done)

From the declared dependencies
<output of the backlog command>

Proposed changes (for the story owner to accept or reject)
| # | Kind | Stories | Evidence | Proposal |
|---|------|---------|----------|----------|
| 1 | missing dependency | CSX-12 needs CSX-4 | CSX-12/AC1 "given an open case"; CSX-4/AC1 opens a case | add CSX-4 to depends-on of CSX-12 |

Conflicts to resolve
Missing prerequisites
Knowledge gaps
```

## 5. Apply only what the user accepts

When the user accepts a proposal, edit only the `depends-on` line of the story named. Do not change ACs, scope, status or any other field; a conflict is resolved by the story owner rewriting the AC, not by you. Changing a `ready` story's dependencies changes its hash, so say that any existing plan for it will need the `story-change-impact` skill.

Run `node harness/check.mjs lint-stories` and `node harness/check.mjs backlog` again and show the new result. Change no file outside `knowledge/user-stories/`.
