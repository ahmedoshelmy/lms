/**
 * A group renamed for a new track (WD-095 to PB-040, see the backend's
 * BUSINESS_RULES "Group names") keeps its old names, and people go on using
 * them. These are the helpers every group search uses so typing "WD-095"
 * still finds it.
 */
export interface NamedGroup {
  name: string;
  /** Oldest first, as the API sends them. Missing from an older backend. */
  formerNames?: readonly string[] | null;
}

function normalise(text: string | null | undefined): string {
  return (text ?? '').toLowerCase().trim();
}

/**
 * The former name a search matched, when it matched a former name and not the
 * current one; null otherwise. The newest such name wins.
 */
export function formerNameMatch(group: NamedGroup, query: string): string | null {
  const q = normalise(query);
  if (!q || group.name.toLowerCase().includes(q)) return null;
  const former = group.formerNames ?? [];
  for (let i = former.length - 1; i >= 0; i--) {
    if (former[i].toLowerCase().includes(q)) return former[i];
  }
  return null;
}

/** Whether a search matches the group's name or any name it used to have. */
export function matchesGroupName(group: NamedGroup, query: string): boolean {
  const q = normalise(query);
  return !q || group.name.toLowerCase().includes(q) || formerNameMatch(group, q) !== null;
}

/**
 * "Formerly WD-095, WD-090": the names a group had, newest first, or an empty
 * string when it never had another. `formerly` is the word to start with, so
 * a card can say it in lower case.
 */
export function formerlyLabel(
  formerNames: readonly string[] | null | undefined,
  formerly = 'Formerly'
): string {
  const names = (formerNames ?? []).filter((name) => name.trim() !== '');
  return names.length ? `${formerly} ${[...names].reverse().join(', ')}` : '';
}

/** The former names as one string, for a dropdown's `filterBy` to search. */
export function formerNamesText(formerNames: readonly string[] | null | undefined): string {
  return (formerNames ?? []).join(' ');
}
