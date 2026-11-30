/**
 * Host half of the timeslot bundle: nothing but a mounted row.
 *
 * The bundle exists to own one browser-side entry (`./client`), so the node
 * half only has to be a valid plugin. It registers no route, resolves no
 * credential and injects no service — that is the whole reason the peak/valley
 * badge can be enabled without the balance route being installed.
 */
export declare const inject: readonly string[];
/** Mount the row. The browser half does all of the work. */
export declare function apply(): void;
