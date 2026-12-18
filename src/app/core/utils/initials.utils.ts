/**
 * A name's initials for an avatar: "Mona Adel" reads "MA". At most two letters;
 * an empty name gives `fallback`'s initials instead.
 */
export function initials(name: string | null | undefined, fallback = ''): string {
  return (name || fallback)
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
