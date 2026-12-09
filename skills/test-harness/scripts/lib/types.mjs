// @ts-check
/**
 * Shared shapes. These JSDoc types must match schemas/*.schema.json; change both together.
 * Nothing here executes.
 */

/**
 * @typedef {Object} Proof
 * @property {string} engine     one of taxonomy ENGINES, or "other"
 * @property {"code" | "model"} subject  what the proof is about
 * @property {string} statement  the theorem, in the engine's syntax or precise prose; hashed into the lock
 * @property {string} [bounds]   for bounded checkers and model checkers: the bound that was explored
 * @property {string} [bridge]   required when subject is "model": an obligation of the same claim that runs real code
 * @property {string} [theorem]  Lean 4 (PF8): the theorem's full name
 * @property {string} [module]   Lean 4 (PF8): the module that declares it
 * @property {string[]} [context] Lean 4 (PF8): the modules the statement is read with, and nothing else
 * @property {string[]} [axioms] Lean 4 (PF8): axioms beyond the standard three that the signer accepts
 */

/**
 * @typedef {Object} Obligation
 * @property {string} id         "<claim id>.<suffix>", cited in test names as [C1.a]
 * @property {string} scope      static | logic | service | product
 * @property {string} depth      hole | policy | example | generated | proven
 * @property {string} [oracle]   required for example, generated, proven
 * @property {string} [approved_by] required when oracle is "recorded"
 * @property {string} [uses]     "<pack>/<item>" this obligation instantiates
 * @property {string} [novel]    one line on why nothing in the installed packs fit
 * @property {Proof} [proof]     required when depth is "proven"
 * @property {string} [judge]    required when depth is "policy": who decides
 * @property {string} [reason]   required when depth is "hole"
 * @property {string} [owner]    required when depth is "hole"
 * @property {string} [expires]  required when depth is "hole": YYYY-MM-DD
 * @property {string} [note]
 */

/**
 * @typedef {Object} Claim
 * @property {string} id         C1, BOOK-12 ...
 * @property {string} statement  one falsifiable sentence
 * @property {string} [quality]  defaults to "functional"
 * @property {"active" | "candidate"} [status] candidates are listed, never gated, never signed
 * @property {boolean} [hard_stop] a failure halts instead of rejecting (secrets, data loss)
 * @property {Obligation[]} obligations
 */

/**
 * @typedef {Object} Story
 * @property {string} id
 * @property {string} title
 * @property {string} [as]
 * @property {string} [want]
 * @property {string} [so]
 * @property {string[]} [acceptance] Given / When / Then lines
 */

/**
 * @typedef {Object} Signature
 * @property {string} signed_by  a person, never an agent
 * @property {string} sha256     contractHash() at signing time
 * @property {string} [signed_on] YYYY-MM-DD
 * @property {"terminal" | "no-terminal"} [via] how the signing command was run; "no-terminal" is the test switch and is reported by the gate
 */

/**
 * @typedef {Object} Contract
 * @property {"ath-contract/v1"} format
 * @property {Story} story
 * @property {Claim[]} claims
 * @property {Signature} [signature]
 */

/**
 * @typedef {Object} Issue
 * @property {string} law   the law id that refused it
 * @property {string} where path into the document, e.g. claims[2].obligations[0]
 * @property {string} message
 */

/**
 * @typedef {Object} CaseRef
 * @property {string} name
 * @property {string} status pass | fail | error | skipped
 * @property {true} [passed_after_retry] JU7, JU10: failed, then passed on a rerun; its status is "fail" and it is never flake evidence
 */

/**
 * A ledger record body. `id` and `prev` are added by the chain.
 * @typedef {Object} LedgerBody
 * @property {"result" | "mutation" | "review" | "failfirst" | "judgement"} kind
 * @property {string} rev      the revision of the code this evidence is about
 * @property {string} [target] obligation id or kept key
 * @property {string} [verdict]
 * @property {Record<string, number>} [counts]
 * @property {CaseRef[]} [cases]
 * @property {string} [format]
 * @property {{ name: string, version?: string, command?: string }} [tool]
 * @property {{ path: string, sha256: string }} [source]
 * @property {string} [seed]
 * @property {string} [counterexample]
 * @property {number} [duration_ms]
 * @property {string} [author]   who wrote the check (a person or an agent role)
 * @property {string} [note]
 * @property {Record<string, unknown>} [proof]
 * @property {Record<string, number>} [totals]
 * @property {Array<Record<string, unknown>>} [survivors]
 * @property {Record<string, number>} [kills_by_target]
 * @property {string} [mutation_scope]
 * @property {string} [lens]
 * @property {number} [score]
 * @property {number} [confidence]
 * @property {string} [reviewer]
 * @property {string} [base_rev]
 * @property {string} [by]
 */

/**
 * @typedef {Object} Config
 * @property {"ath-config/v1"} format
 * @property {{ require: "off" | "warn" | "require" }} reuse
 * @property {{ fail_first: "off" | "warn" | "require", mutation: { required: boolean, min_score: number }, min_runs?: number }} calibration  min_runs: agreeing runs a service or product check needs at one revision
 * @property {{ required: boolean, min_reviewers: number, tau: number, weights: Record<string, number> }} review
 * @property {{ require_seed: boolean }} generated
 * @property {{ forbid: Record<string, string[]>, engines?: Record<string, any>, other_checkers?: string[], require_run?: boolean, unpinned?: "list" | "refuse" }} [proof]  extra source text to report as an unproven assumption, per engine; engines a team declares (CF3)
 * @property {{ uncited_failures: "off" | "warn" | "require", require_run?: boolean }} [evidence]  what to do when a test that cites no obligation fails; EV11: whether a typed-in exit code counts (default: it does not)
 */

/**
 * @typedef {Object} ObligationStatus
 * @property {string} id
 * @property {string} claim
 * @property {string} scope
 * @property {string} depth
 * @property {"pass" | "fail" | "hole" | "quarantined"} status
 * @property {string} detail
 */

/**
 * VB-13: what the CLI and the gate read of a ledger record's fields, typed, so no reader needs a cast to any.
 * A ledger record is checked JSON (ChainRecord, Record<string, unknown>); these views name the parts read.
 * @typedef {{ path: string, sha256: string }} FileRef
 * @typedef {{ path?: string, sha256?: string, files?: FileRef[] }} SourceView  a result's report file(s)
 * @typedef {{ list?: unknown[], extra?: unknown[], count?: number }} AxiomsView  Lean's #print axioms, as recorded
 * @typedef {{ files?: Array<FileRef & { found?: string[] }>, pin?: { ok?: boolean, v?: number, context_files?: FileRef[], build_files?: FileRef[], packages?: string[], tripwire?: Array<FileRef & { marker: string, line: number }>, not_pinned?: string[] }, axioms?: AxiomsView }} ProofView  a proof record's proof
 */

export {};
