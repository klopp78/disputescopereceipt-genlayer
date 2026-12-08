# DisputeScopeReceipt

A reusable GenLayer Intelligent Contract for **bilaterally agreed dispute scope**.
Before two parties start work, they freeze inclusion/exclusion clauses and a named
route. Later, validators decide whether an asserted dispute fits those clauses.
This is not a payment executor, legal opinion, identity attestation or merits verdict.

## Trust boundary

Both addresses consent to the exact complete terms hash. The full terms, issue and
respondent statement are stored on-chain: **public material only; no private data**.
The respondent's statement is an authenticated assertion, not independent factual
evidence. There is no external retrieval or zkTLS proof verification in this version.
Missing or contested facts that determine applicability must remain inconclusive.
The named route is a label: no external court, wallet or executor integration is
claimed. Third-party consumers must explicitly integrate and verify receipts.

## State machine

1. `propose_agreement(counterparty, terms_json, accept_by, file_by, response_seconds, resolution_seconds)`
   returns its own `dsa_*` ID. Parties must differ. Terms, addresses, chain, contract,
   windows, time and sequence are bound into that ID with canonical SHA-256.
2. Only the counterparty calls `accept_agreement(id, expected_terms_hash)` before
   the acceptance deadline. The proposer can close an unaccepted proposal; after
   expiry anyone can close it. Accepted terms cannot be edited or unilaterally revoked.
3. Either party calls `file_dispute(agreement_id, issue)` before filing expiry,
   returning a `dsc_*` ID. Cases have separate response/resolution deadlines and
   cannot block another party's case through a sole shared challenge slot.
4. Only the named opposing party may `respond_dispute(case_id, response)` once,
   before the response deadline. Without a response, assessment waits for that window.
5. Either party calls `assess_scope(case_id)`. In a nondeterministic consensus block,
   a leader evaluates each frozen clause and validators independently check EVERY
   finding, quote and explanation. The contract derives the outcome and route:
   an applicable exclusion wins; otherwise uncertainty is inconclusive; otherwise
   a matching inclusion gives in_scope; no inclusion gives out_of_scope.
6. Each assessment returns an immutable `dsr_*` receipt committing full materials,
   consent, findings, outcome and time. Inconclusive cases can retry at most three
   times without changing submitted materials. A new record is required for a new issue.
7. After resolution expiry or three inconclusive attempts, anyone can call
   `close_expired_case`. It becomes `closed_unresolved`, never implicit admission.

Read methods: `get_version`, `get_agreement`, `get_case`, `get_receipt`, and paginated
`list_agreements(offset, limit)` / `list_cases(offset, limit)` (limit 1..50).
Each case retains all receipt IDs; there is no global latest-ID lookup.

## Terms format

```json
{"route":"Technical support panel / scope admission only","clauses":[
 {"id":"delivery","kind":"include","text":"Disputes alleging missing fields in the delivered technical JSON report are included."},
 {"id":"investment","kind":"exclude","text":"Disputes about investment losses or token prices are excluded."}
]}
```

There are 1..6 ordered clauses, unique ASCII IDs and at least one inclusion.
Complete UTF-8 input is retained, not silently truncated. Public issue and response
are limited to 4,000 bytes each. Response window: 60..86,400 seconds; resolution
window after the response deadline: 120..86,400 seconds. Exact deadlines are closed
boundaries. Only chain time is used; unavailable time fails closed.

## Reproduce

```sh
pip install -r requirements-test.txt
GENVM_VERSION=v0.6.0-rc19 python -m pytest tests -q
```

52 tests pass in [public CI](https://github.com/klopp78/disputescopereceipt-genlayer/actions/runs/48090834147).
Tests execute the submitted contract through official GenLayer Direct Mode, with
mocked LLM host answers. They cover permissions, consent/content binding, all outcome
classes, exclusions, deadlines, retries/history, concurrent IDs, malformed answers,
validator disagreement, prompt-injection schema rejection and tampered receipts.
Mocked tests do not establish live model accuracy or a live network deployment.

## Deployment status

GenVM v0.4 on Studionet (61999):
[`0x09c54cCec244ACB0E1d6d8a1AA87b2171D584d3F`](https://explorer-studio.genlayer.com/address/0x09c54cCec244ACB0E1d6d8a1AA87b2171D584d3F).
Deployment transaction finalized successfully; the complete deployed source matches
commit `49546d6fd747f98b056dbd9988aec5424e6bbc5b`. See
`deployments/source-verification.json`. Reproduce read-only with `npm ci` and
`npm run verify:deployment`. It never accepts a key or sends transactions.

The **complete synthetic two-account workflow is finalized and verified**:
propose, counterparty acceptance, dispute filing, opposing-party response, and
consensus scope assessment. Its result is `in_scope`; the applicable delivery
clause, inapplicable investment exclusion and explanations are in the receipt.

- Agreement: `dsa_52bce52caac46322f4f75ea9485c9f86213fb94ecff52b501eb9e61c834f92a7`
- Case: `dsc_a07a344f46ec4376f11356952dc6b08d0b2f08f5dcea58c17b1cca058cbdde64`
- Receipt: `dsr_f831bee60b846d6816f011338742952600bc6a3635fe6fa6909e7e278c77ab26`
- Assessment: [finalized transaction](https://explorer-studio.genlayer.com/tx/0xf0cdae675640728c5be691146ca26bbbd9d59858009f3b73deef1fb4a2c8b9d8)

Run `npm run verify:workflow` to independently reproduce
`deployments/live-proof.json`. The script verifies the five transactions' exact
input arguments, named senders, destination, full-consensus mode, successful
finality and specific returned IDs. It then recomputes content and record hashes,
checks all frozen-material bindings, derives the outcome and checks pagination.
It is read-only and never requests a wallet. Studio RPC must be available.

The proof also retains three **failed** attempts separately: empty acceptance
arguments, a malformed model answer and a non-party assessment. None generated
an assessment receipt. The malformed model transaction demonstrates a real
reliability limitation: strict output validation can reject a model answer, so
clients must verify execution success and recover without altering the case.
One leader-only simulation succeeded but is not counted as on-chain evidence.
Only the later successful full-consensus assessment is used for the receipt.

All demonstration accounts are developer-controlled and user value was zero.
This demo is not organic usage, a legal agreement, model-accuracy benchmarking or
proof of payment. Never mistake a finalized error transaction for a successful write.
This is an Intelligent Contracts submission, not a standalone browser application.
