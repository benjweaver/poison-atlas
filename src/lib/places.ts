export interface Place {
  code: string
  name: string
}

export function fold(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

// Exact names and codes beat prefixes, then fragments. Never hide a place just
// because a filter or incomplete atlas coverage leaves it with zero matches.
export function findPlaces(places: Place[], query: string, counts: Map<string, number>) {
  const q = fold(query)
  if (!q)
    return places
      .filter((p) => p.code.length === 2)
      .sort(
        (a, b) =>
          (counts.get(b.code) ?? 0) - (counts.get(a.code) ?? 0) || a.name.localeCompare(b.name),
      )
      .slice(0, 8)
  return places
    .flatMap((place) => {
      const name = fold(place.name)
      const code = place.code.toLowerCase()
      const rank =
        name === q || code === q
          ? 0
          : name.startsWith(q)
            ? 1
            : name.includes(q) || (code.startsWith(q) && q.length > 2) || code.endsWith('-' + q)
              ? 2
              : -1
      return rank < 0 ? [] : [{ place, rank }]
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.place.code.length - b.place.code.length ||
        a.place.name.localeCompare(b.place.name),
    )
    .slice(0, 12)
    .map((r) => r.place)
}
