/**
 * Rule sets per market. Regulators differ on how fast a game may be played and what a player
 * must be shown, so those requirements are data, not code: the server is started with a rule
 * set, enforces what it can, and sends it to the client in WELCOME.
 *
 * Only requirements this game actually implements are listed. docs/compliance.md maps each field
 * to the rule it comes from, the code that enforces it and the test that proves it.
 */
export interface JurisdictionRules {
  readonly id: 'default' | 'ukgc';
  /** Shortest time, in ms, from one "bets open" to the next. A table that would run faster does not start. */
  readonly minRoundMs: number;
  /** Whether the player is shown how long they have played and how much they are up or down. */
  readonly showSessionInfo: boolean;
}

/** No market-specific requirements. */
export const DEFAULT_RULES: JurisdictionRules = { id: 'default', minRoundMs: 0, showSessionInfo: false };

/**
 * Great Britain, UKGC remote technical standards: a casino game other than a slot has a game
 * cycle of at least five seconds (RTS 14), and the player can see time played and net position.
 */
export const UKGC_RULES: JurisdictionRules = { id: 'ukgc', minRoundMs: 5000, showSessionInfo: true };

/** Every rule set, by id. */
export const RULE_SETS: Readonly<Record<JurisdictionRules['id'], JurisdictionRules>> = { default: DEFAULT_RULES, ukgc: UKGC_RULES };

/** Look a rule set up by name; anything unknown gets the default. */
export const rulesFor = (id: string | null | undefined): JurisdictionRules =>
  id !== null && id !== undefined && Object.hasOwn(RULE_SETS, id) ? RULE_SETS[id as JurisdictionRules['id']] : DEFAULT_RULES;
