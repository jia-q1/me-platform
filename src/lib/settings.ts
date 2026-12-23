/**
 * Switches for parts of the site that wait on an owner decision.
 */

/**
 * "On track" / "Behind" labels, "X of Y on track" counts and the status filter.
 * Hidden (Dec 2026) until the owner agrees a rule for when a KPI is on track: the
 * pipeline's rule in pipeline/build.py is provisional. Set to true to show them again.
 */
export const SHOW_ON_TRACK = false;

/**
 * The person responsible for the platform, shown on the home page (owner, 23 Dec 2026).
 * Contacts aren't entered on the platform any more.
 */
export const FOCAL_POINT = { name: 'Joelle-Seme Park', title: 'M&E focal point' };
