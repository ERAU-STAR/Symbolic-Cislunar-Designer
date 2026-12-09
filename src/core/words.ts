// Word strings, coarse alphabet, class keys and the prefix-match rule.
import { NAMES, COARSE, ID, isLunar } from './symbols';
import { classEnd } from './cr3bp';

export function fineName(id: number) { return NAMES[id]; }
/** marks a trajectory that came back inside the Earth-return radius (screens 2-4, optional) */
export const RETURN_MARK = '⊕';
/** Symbolic-dynamics notation: symbols separated by spaces, the dot placed before x_0, the region entered at time
 *  zero (x_-2 x_-1 . x_0 x_1 ...). A word that starts on a section (src, tgt, ...) has the dot before tgt. */
export const DOT = '.';
export function dotted(names: string[], k = 1): string {
  const i = Math.max(0, Math.min(k, names.length));
  return [...names.slice(0, i), DOT, ...names.slice(i)].join(' ');
}
/** the same for a space-separated word */
export const dotWord = (w: string, k = 1) => dotted(w.split(' ').filter(Boolean), k);

/** map ids to names in the chosen alphabet, removing consecutive duplicates */
export function wordNames(tokens: number[], coarse: boolean): string[] {
  const out: string[] = [];
  for (const id of tokens) {
    const n = coarse ? COARSE[id] : NAMES[id];
    if (out[out.length - 1] !== n) out.push(n);
  }
  return out;
}

/** star the terminal impact token as in the paper (M_C*, E_C*) */
export function decorate(names: string[], status: number): string[] {
  const a = names.slice();
  if ((status === 1 || status === 2) && a.length) a[a.length - 1] += '*';
  if (status === 4) a.push(RETURN_MARK);
  return a;
}

/** paper class word: truncated after the first exit from the lunar region */
export function classWord(tokens: number[], status: number, coarse: boolean): string {
  const k = classEnd(tokens);
  const t = k >= 0 ? tokens.slice(0, k + 1) : tokens;
  const impact = k < 0 && (status === 1 || status === 2);
  const names = wordNames(t, coarse);
  if (impact) names[names.length - 1] += '*';
  else if (k < 0 && names.length && isLunar(t[t.length - 1]) && status !== 4) names.push('M_*'); // still lunar at horizon
  if (status === 4) names.push(RETURN_MARK); // came back inside the Earth-return radius (after the class word)
  return names.join(' ');
}

/** number of leading user tokens realized by the trajectory (prefix match) */
export function matchLength(tokens: number[], user: number[], coarse: boolean, anySrc = false): number {
  const a = wordNames(tokens, coarse), b = wordNames(user, coarse);
  // anySrc (joined sections): the first symbol is the region the state starts in, whichever part of the section
  let k = anySrc && a.length && b.length ? 1 : 0;
  while (k < a.length && k < b.length && a[k] === b[k]) k++;
  return k;
}

export function isFullMatch(tokens: number[], user: number[], coarse: boolean) {
  return matchLength(tokens, user, coarse) === wordNames(user, coarse).length;
}

export const lunarEntryIndex = (user: number[]) =>
  user.length >= 2 && !isLunar(user[0]) && isLunar(user[1]) && user[1] !== ID.MC ? 0 : -1;
