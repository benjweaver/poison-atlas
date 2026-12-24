import { onUnmounted, ref, type Ref } from 'vue'

export function readSaved(raw: string | null, known: Set<string>) {
  try {
    const data: unknown = JSON.parse(raw ?? '[]')
    if (Array.isArray(data)) return new Set<string>(data.filter((id) => known.has(id)))
  } catch {
    // A malformed entry must not prevent the rest of the atlas from loading.
  }
  return new Set<string>()
}

// Keep a session copy even when the browser denies access to storage.
export function useBookmarks(ids: string[], key: string) {
  const known = new Set(ids)
  const saved: Ref<Set<string>> = ref(new Set())
  const temporary = ref(false)
  function load() {
    try {
      saved.value = readSaved(localStorage.getItem(key), known)
    } catch {
      temporary.value = true
    }
  }
  function toggle(id: string) {
    if (saved.value.has(id)) saved.value.delete(id)
    else saved.value.add(id)
    try {
      localStorage.setItem(key, JSON.stringify([...saved.value]))
      temporary.value = false
    } catch {
      temporary.value = true
    }
  }
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) load()
  }
  load()
  window.addEventListener('storage', sync)
  onUnmounted(() => window.removeEventListener('storage', sync))
  return { saved, temporary, toggle }
}

// Within a danger level, show one of each group before repeating any.
// Stable sorting keeps the existing name order within each group.
export function galleryOrder<T extends { species: { group: string; danger: number } }>(
  matches: T[],
) {
  const seen = new Map<string, number>()
  return matches
    .map((match) => {
      const key = match.species.danger + ':' + match.species.group
      const round = seen.get(key) ?? 0
      seen.set(key, round + 1)
      return { match, round }
    })
    .sort((a, b) => b.match.species.danger - a.match.species.danger || a.round - b.round)
    .map((row) => row.match)
}
