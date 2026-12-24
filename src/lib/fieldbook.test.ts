import { galleryOrder, readSaved } from './fieldbook'
import { findPlaces } from './places'

const places = [
  { name: 'Testland', code: 'TT' },
  { name: 'Tést', code: 'TT-AA' },
  { name: 'Example', code: 'EX' },
]
const counts = new Map([['EX', 8]])
it('ranks countries by filtered species count, keeping zero matches', () => {
  expect(findPlaces(places, '', counts).map((p) => p.code)).toEqual(['EX', 'TT'])
})
it('finds places by name or code and puts exact matches first', () => {
  for (const term of ['test', ' TT-aa ', 'aa', 'TÉST']) {
    expect(findPlaces(places, term, counts)[0]?.code).toBe('TT-AA')
  }
  expect(findPlaces(places, 'nowhere', counts)).toEqual([])
})
it('discards malformed bookmarks, duplicates, and species no longer listed', () => {
  const known = new Set(['example'])
  for (const raw of ['{', null, '{}']) expect(readSaved(raw, known).size).toBe(0)
  expect([...readSaved('["example","gone",3,"example"]', known)]).toEqual(['example'])
})

it('varies groups without demoting a higher danger level or reordering the list', () => {
  const row = (group: string, danger: number) => ({ species: { group, danger } })
  const a = row('x', 4),
    b = row('x', 4),
    c = row('y', 4),
    d = row('z', 3)
  const input = [a, b, c, d]
  expect(galleryOrder(input)).toEqual([a, c, b, d])
  expect(input).toEqual([a, b, c, d])
})
