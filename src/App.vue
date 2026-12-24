<script setup lang="ts">
import allSpecies from 'virtual:species'
import {
  nextTick,
  computed,
  defineAsyncComponent,
  reactive,
  ref,
  shallowRef,
  watch,
  watchEffect,
} from 'vue'

import PlaceFinder from '@/components/PlaceFinder.vue'
import { galleryOrder, useBookmarks } from '@/lib/fieldbook'
import { fold } from '@/lib/places'
import FilterBar from '@/components/FilterBar.vue'
import InfoTip from '@/components/InfoTip.vue'
import MapLegend from '@/components/MapLegend.vue'
import PlaceNav from '@/components/PlaceNav.vue'
import SpeciesCard from '@/components/SpeciesCard.vue'
import SpeciesDetail from '@/components/SpeciesDetail.vue'
import AppIcon from '@/components/AppIcon.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'
import type { Species } from '@/data/schema'
import { GROUPS, type Group } from '@/data/taxonomy'
import {
  loadCountries,
  loadRecords,
  loadSubdivisions,
  wikipediaUrl,
  type RecordPoints,
  type Regions,
} from '@/lib/geo'
import {
  countryOf,
  countsByCountry,
  countsBySubdivision,
  isSubdivision,
  placesOf,
  speciesIn,
  type Match,
} from '@/lib/regions'
import { setHead } from '@/lib/head'
import { useUrlState } from '@/lib/url-state'

// MapLibre is most of the JavaScript. Loading it separately lets the species
// list render straight away while the map is still downloading.
const AtlasMap = defineAsyncComponent(() => import('@/components/AtlasMap.vue'))

const view = useUrlState()
const places = shallowRef<{ code: string; name: string }[]>([])
const { saved, toggle, temporary } = useBookmarks(
  allSpecies.map((s) => s.slug),
  'poison-atlas.saved',
)
const savedOnly = ref(false)
const gallery = ref(true)
const alphabetical = ref(false)
function clearFilters() {
  view.groups = []
  view.query = ''
  view.minDanger = 1
  view.facet = ''
}
function resetAtlas() {
  savedOnly.value = false
  clearFilters()
  selectRegion(null)
}
function browseSaved() {
  savedOnly.value = !savedOnly.value
  view.species = null
  if (savedOnly.value) {
    clearFilters()
    selectRegion(null)
  }
  if (isPhone()) showMap()
}
function surprise() {
  const choices = listed.value.filter(({ species }) => species.slug !== view.species)
  const pick = choices[Math.floor(Math.random() * choices.length)]
  if (pick) view.species = pick.species.slug
}

// Region code → display name and Wikidata id, filled in as boundary files load.
const names = reactive(new Map<string, string>())
import('./lib/place-index').then(({ index }) => {
  places.value = index.map(([code, name]) => ({ code, name }))
  for (const [code, name] of index) names.set(code, name)
})
const wikidata = new Map<string, string>()
function remember(regions: Regions | null) {
  for (const f of regions?.features ?? []) {
    names.set(f.properties.code, f.properties.name ?? f.properties.code)
    if (f.properties.wikidata) wikidata.set(f.properties.code, f.properties.wikidata)
  }
}
const regionName = (code: string) => names.get(code) ?? code
const regionLink = (code: string) => wikipediaUrl(regionName(code), wikidata.get(code))

const countries = shallowRef<Regions | null>(null)
const loadError = ref<string | null>(null)
loadCountries()
  .then((c) => {
    remember(c)
    countries.value = c
  })
  .catch((e: Error) => (loadError.value = e.message))

// ── Filtering ─────────────────────────────────────────────────────────────
const available = GROUPS.filter((g) => allSpecies.some((s) => s.group === g))

// Names, and also what a species is mistaken for and its toxins: searching
// "wild garlic" finds the plants people pick instead of it.
function matchesQuery(s: Species, q: string): boolean {
  if (!q) return true
  const needle = fold(q)
  return [
    s.name,
    s.scientificName,
    s.toxins.text,
    ...(s.lookalikes ?? []).flatMap((l) => [l.name, l.scientificName]),
  ].some((text) => fold(text).includes(needle))
}

const filtering = computed(
  () => !!(view.facet || view.groups.length || view.query || view.minDanger > 1),
)

const filtered = computed(() =>
  allSpecies.filter(
    (s) =>
      (!savedOnly.value || saved.value.has(s.slug)) &&
      (!view.groups.length || view.groups.includes(s.group)) &&
      (!view.facet ||
        s.exposure.routes.some((r) => r === view.facet) ||
        s.animals?.who.some((animal) => animal === view.facet)) &&
      s.danger >= view.minDanger &&
      matchesQuery(s, view.query),
  ),
)

// ── Selected place ────────────────────────────────────────────────────────
const country = computed(() => (view.region ? countryOf(view.region) : null))
const subdivisions = shallowRef<Regions | null>(null)

watch(
  country,
  async (cc) => {
    subdivisions.value = null
    if (!cc) return
    const subs = await loadSubdivisions(cc)
    if (country.value !== cc) return // the user moved on while it loaded
    remember(subs)
    subdivisions.value = subs
  },
  { immediate: true },
)

const countryCounts = computed(() => countsByCountry(filtered.value))
const subdivisionCounts = computed(() =>
  subdivisions.value
    ? countsBySubdivision(
        filtered.value,
        subdivisions.value.features.map((f) => f.properties.code),
      )
    : new Map<string, number>(),
)

const matches = computed<Match[]>(() =>
  view.region
    ? speciesIn(filtered.value, view.region)
    : [...filtered.value]
        .sort((a, b) => b.danger - a.danger || a.name.localeCompare(b.name))
        .map((species) => ({ species, countryWide: false, introduced: false })),
)

const listed = computed(() =>
  alphabetical.value
    ? [...matches.value].sort((a, b) => a.species.name.localeCompare(b.species.name))
    : gallery.value
      ? galleryOrder(matches.value)
      : matches.value,
)

watch(
  () => [
    view.region,
    view.query,
    view.groups.join(','),
    view.facet,
    view.minDanger,
    savedOnly.value,
    alphabetical.value,
    gallery.value,
  ],
  () => {
    content.value?.scrollTo({ top: 0 })
  },
)

// ── Selected species ──────────────────────────────────────────────────────
const selectedSpecies = computed(() => allSpecies.find((s) => s.slug === view.species) ?? null)
const range = shallowRef<Regions | null>(null)

// A species' range can mix whole countries with states from several
// countries, so its shape is assembled from whichever boundary files it needs.
watch(
  [selectedSpecies, countries],
  async ([species, all]) => {
    range.value = null
    if (!species || !all) return
    const codes = new Set(placesOf(species))
    const needed = [...new Set([...codes].filter(isSubdivision).map(countryOf))]
    const subs = await Promise.all(needed.map(loadSubdivisions))
    if (selectedSpecies.value !== species) return
    subs.forEach(remember)
    const unrecorded = new Set(species.unrecorded ?? [])
    const introduced = new Set(species.introduced ?? [])
    range.value = {
      type: 'FeatureCollection',
      features: [all, ...subs].flatMap(
        (r) =>
          r?.features
            .filter((f) => codes.has(f.properties.code))
            .map((f) => ({
              ...f,
              properties: {
                ...f.properties,
                recorded: !unrecorded.has(f.properties.code),
                introduced: introduced.has(f.properties.code),
              },
            })) ?? [],
      ),
    }
  },
  { immediate: true },
)

// The species' record grid: dots where it has actually been recorded.
const records = shallowRef<RecordPoints | null>(null)
watch(
  selectedSpecies,
  async (species) => {
    records.value = null
    if (!species?.records) return
    const grid = await loadRecords(species.slug)
    if (selectedSpecies.value !== species || !grid) return
    // A dot is drawn only if its territory is in the species' lists (or it's
    // on the high seas), so the dots and the places listed always agree. A
    // country listed whole covers dots tagged with any of its states. Dots
    // where it was introduced are coloured as such.
    const listed = new Set(placesOf(species))
    const introduced = new Set(species.introduced ?? [])
    const has = (set: Set<string>, code: string) => set.has(code) || set.has(countryOf(code))
    records.value = {
      ...grid,
      features: grid.features
        .filter((f) => !f.properties.code || has(listed, f.properties.code))
        .map((f) => ({
          ...f,
          properties: {
            ...f.properties,
            introduced: !!f.properties.code && has(introduced, f.properties.code),
          },
        })),
    }
  },
  { immediate: true },
)

// ── Navigation ────────────────────────────────────────────────────────────
function selectRegion(code: string | null) {
  view.region = code
  view.species = null
}

// A map click. Clicking a place opens it; clicking empty sea steps out one
// level, like Escape: a species closes back to its place, and a place back to
// the world. (Clicks on a sea species' record dots don't count as empty sea;
// see AtlasMap.vue.)
function onMapSelect(code: string | null) {
  if (code) selectRegion(code)
  else stepOut()
}

function stepOut() {
  if (view.species) view.species = null
  else if (view.region) selectRegion(null)
}

const breadcrumb = computed(() => {
  const crumbs: { code: string | null; label: string }[] = [{ code: null, label: 'World' }]
  if (country.value) crumbs.push({ code: country.value, label: regionName(country.value) })
  if (view.region && isSubdivision(view.region)) {
    crumbs.push({ code: view.region, label: regionName(view.region) })
  }
  return crumbs
})

// ── Page title and description ────────────────────────────────────────────
// Each species and place gets its own, so search engines can list them.
// Counts use every species, not the current filters.
const TITLE = 'Poison Atlas · Poisonous plants, fungi, and animals by country and state'
const DESCRIPTION =
  'An interactive world map of poisonous plants, mushrooms, and animals that can seriously ' +
  'harm people who eat, touch, or breathe them, by country and state, with a source for ' +
  'every claim. Not an identification or foraging guide.'
const NOUNS: Record<Group, [string, string] | null> = {
  plant: ['plant', 'plants'],
  fungus: ['fungus', 'fungi'],
  amphibian: ['amphibian', 'amphibians'],
  fish: ['fish', 'fish'],
  reptile: ['reptile', 'reptiles'],
  insect: ['insect', 'insects'],
  other: null,
}
// "12 plants, 5 fungi, and 3 amphibians": the three biggest groups.
function breakdown(species: Species[]): string {
  const counts = new Map<Group, number>()
  for (const s of species) counts.set(s.group, (counts.get(s.group) ?? 0) + 1)
  const parts = [...counts]
    .filter(([group]) => NOUNS[group])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([group, n]) => `${n} ${NOUNS[group]![n === 1 ? 0 : 1]}`)
  if (parts.length < 2) return parts.join('')
  return `${parts.slice(0, -1).join(', ')}${parts.length > 2 ? ',' : ''} and ${parts.at(-1)}`
}
watchEffect(() => {
  const species = selectedSpecies.value
  if (species) {
    return setHead({
      title: `${species.name} (${species.scientificName}) · Poison Atlas`,
      description: `${species.summary} See where it lives, by country and state, with sources.`,
      path: `/?s=${species.slug}`,
    })
  }
  // A place's name arrives with its boundary file; until then, the general
  // title, rather than a bare code like "US-SC".
  const place = view.region ? names.get(view.region) : undefined
  if (view.region && place) {
    const found = speciesIn(allSpecies, view.region).map((m) => m.species)
    const n = found.length
    return setHead({
      title: `Poisonous species in ${place} · Poison Atlas`,
      description:
        `${n} poisonous species recorded in ${place}` +
        (n > 1 ? `, including ${breakdown(found)}` : '') +
        '. See where each one lives, how dangerous it is, and the sources.',
      path: `/?r=${view.region}`,
    })
  }
  setHead({ title: TITLE, description: DESCRIPTION, path: '/' })
})

// What tapping open sea on the map does, as the map offers it on touch screens.
const stepOutLabel = computed(() => {
  if (selectedSpecies.value) return `Close ${selectedSpecies.value.name}`
  if (view.region) return 'Back to World'
  return null
})

// Carry the place across atlases. Search, bookmarks, and filters belong to this atlas.
const otherAtlas = computed(() => {
  const url = new URL('https://venom-atlas.benjweaver.dev')
  if (view.region) url.searchParams.set('r', view.region)
  return url.href
})
const MAP_COUNTRIES = __MAP_COUNTRIES__

// Optional support payments (a Stripe Payment Link, pay what you want).
const SUPPORT_URL = 'https://buy.stripe.com/14AdRa94WcuJbMYfNp2ZO02'
const SOURCE_URL = 'https://github.com/benjweaver/poison-atlas'
const SAFETY_NOTE =
  'Not an identification or foraging guide, and not medical advice. If someone may have been ' +
  "poisoned, contact poison control. A species not listed here isn't necessarily safe."

// Keep the reading position when returning from a profile, including Back.
let returnPosition: { offset: number; region: string | null; slug: string } | undefined
const navBar = ref<HTMLElement>()
const content = ref<HTMLElement>()
const motion = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth')
const isPhone = () => !matchMedia('(min-width: 768px)').matches
watch(
  () => view.species,
  async (slug, previous) => {
    if (slug && !previous)
      returnPosition = {
        offset: isPhone() ? scrollY : (content.value?.scrollTop ?? 0),
        region: view.region,
        slug,
      }
    await nextTick()
    if (slug) {
      content.value?.scrollTo({ top: 0 })
      navBar.value?.focus({ preventScroll: true })
      if (isPhone()) navBar.value?.scrollIntoView({ behavior: motion() })
    } else if (returnPosition && returnPosition.region === view.region) {
      const { offset, slug: opened } = returnPosition
      const trigger = document.getElementById('species-' + opened)
      if (trigger) {
        if (isPhone()) window.scrollTo({ top: offset })
        else content.value?.scrollTo({ top: offset })
        trigger.focus({ preventScroll: true })
      }
      returnPosition = undefined
    }
  },
)
function showMap() {
  scrollTo({ top: 0, behavior: motion() })
}

addEventListener('keydown', (e) => {
  if (
    e.key !== 'Escape' ||
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLSelectElement
  )
    return
  stepOut()
})
</script>

<template>
  <!-- Phones: map on top, then the panel, and the whole page scrolls.
       Wider screens: map and panel side by side, the panel scrolling on its own. -->
  <div class="md:flex md:h-full md:flex-col">
    <header
      class="flex items-center gap-2 border-b border-(--line) bg-(--surface) px-3 md:gap-3 py-2.5 md:px-6 md:py-3"
    >
      <h1 class="shrink-0">
        <button type="button" class="flex items-center gap-2" @click="resetAtlas">
          <img src="/favicon.svg" class="size-8 max-[360px]:hidden md:size-10" alt="" />
          <span class="font-serif text-2xl font-bold tracking-tight max-[375px]:text-xl md:text-3xl"
            >Poison<span class="text-(--accent)"> Atlas</span></span
          >
        </button>
      </h1>
      <span class="hidden border-l border-(--line) pl-4 text-sm text-(--muted) lg:block"
        >{{ allSpecies.length }} poisonous species · {{ MAP_COUNTRIES }} countries and
        territories</span
      >
      <div class="flex-1"></div>
      <a
        :href="otherAtlas"
        class="text-sm font-semibold text-(--venom-accent) hover:underline max-[375px]:hidden"
        ><span class="max-md:sr-only">Venom Atlas ↗</span><AppIcon name="globe" class="md:hidden"
      /></a>
      <button
        type="button"
        :aria-pressed="savedOnly"
        class="flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ring-1 ring-(--line)"
        :class="savedOnly ? 'bg-(--accent) text-(--on-accent)' : 'hover:bg-(--surface-2)'"
        @click="browseSaved"
      >
        <AppIcon name="bookmark" :class="{ 'fill-current': savedOnly }" />Saved<span
          v-if="saved.size"
          class="tabular-nums"
          >{{ saved.size }}</span
        >
      </button>
      <ThemeToggle />
    </header>
    <div class="md:flex md:min-h-0 md:flex-1">
      <main class="relative md:h-full md:min-w-0 md:flex-1">
        <PlaceFinder
          :places="places"
          :counts="countryCounts"
          :species="filtered"
          @select="selectRegion"
        />
        <div class="h-[31svh] min-h-56 md:h-full md:min-h-0">
          <AtlasMap
            v-if="countries"
            :countries="countries"
            :country-counts="countryCounts"
            :subdivisions="subdivisions"
            :subdivision-counts="subdivisionCounts"
            :selected="view.region"
            :range="range"
            :records="records"
            :aquatic="!!selectedSpecies?.aquatic"
            :step-out="stepOutLabel"
            @select="onMapSelect"
          />
          <p v-else-if="loadError" class="p-6 text-sm text-(--accent)">{{ loadError }}</p>
        </div>
        <MapLegend
          v-if="countries"
          :range="!!range"
          :records="!!records"
          :unrecorded="!!selectedSpecies?.unrecorded?.length"
          :introduced="!!selectedSpecies?.introduced?.length"
          :aquatic="selectedSpecies?.aquatic"
          class="max-md:flex max-md:flex-wrap max-md:items-center max-md:justify-center max-md:gap-x-3 max-md:rounded-none max-md:gap-y-1 md:absolute md:bottom-9 md:left-5 md:max-w-[calc(100%-4rem)]"
        />
      </main>

      <aside
        class="bg-(--surface) md:flex md:w-[clamp(390px,36vw,540px)] md:flex-col md:border-l md:border-(--line)"
      >
        <div v-if="!selectedSpecies" class="border-b border-(--line) px-4 py-3 md:py-4">
          <FilterBar
            v-model:groups="view.groups"
            v-model:facet="view.facet"
            v-model:query="view.query"
            v-model:min-danger="view.minDanger"
            :available="available"
          />
        </div>

        <!-- Sticks to the top of the screen on phones as the page scrolls. -->
        <div ref="navBar" tabindex="-1" class="outline-none sticky top-0 z-20 md:static">
          <PlaceNav
            v-if="view.region || selectedSpecies"
            :crumbs="breadcrumb"
            :species="selectedSpecies?.name"
            @go="selectRegion"
            @close="view.species = null"
            @map="showMap"
          />
          <div
            v-if="!selectedSpecies"
            class="flex flex-wrap items-center gap-2 border-b border-(--line) bg-(--surface) px-4 py-2"
          >
            <h2
              class="mr-auto flex items-baseline gap-2 font-serif text-xl font-bold tracking-tight"
            >
              {{ savedOnly ? 'Saved' : 'Species' }}
              <span
                role="status"
                class="font-sans text-sm font-medium tabular-nums text-(--muted)"
                >{{ listed.length }}</span
              >
            </h2>
            <select
              v-model="alphabetical"
              aria-label="Sort species"
              class="max-w-28 rounded-md bg-(--surface) py-2 text-sm font-medium text-(--muted)"
            >
              <option :value="false">By danger</option>
              <option :value="true">Name A–Z</option>
            </select>
            <button
              class="tool"
              :disabled="!listed.length"
              title="Surprise me"
              aria-label="Open a random matching species"
              @click="surprise"
            >
              <AppIcon name="shuffle" />
            </button>
            <button
              class="tool"
              :aria-label="gallery ? 'Show list' : 'Show gallery'"
              :title="gallery ? 'Show list' : 'Show gallery'"
              @click="gallery = !gallery"
            >
              <AppIcon :name="gallery ? 'list' : 'grid'" />
            </button>
            <button
              v-if="!view.region"
              class="tool md:hidden"
              aria-label="Back to the map"
              @click="showMap"
            >
              <AppIcon name="map" />
            </button>
          </div>
          <p v-if="temporary" role="status" class="bg-(--surface-2) px-4 py-1 text-xs">
            Bookmarks are available only in this tab.
          </p>
        </div>

        <div ref="content" class="p-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
          <div v-if="selectedSpecies" class="mb-3 flex items-center justify-between gap-3">
            <button
              class="inline-flex min-h-10 items-center gap-2 rounded-lg bg-(--surface-2) px-3 text-sm font-semibold text-(--accent)"
              :aria-pressed="saved.has(selectedSpecies.slug)"
              @click="toggle(selectedSpecies.slug)"
            >
              <AppIcon
                name="bookmark"
                :class="{ 'fill-current': saved.has(selectedSpecies.slug) }"
              />{{ saved.has(selectedSpecies.slug) ? 'Saved' : 'Save species' }}
            </button>
            <button
              v-if="listed.length > 1"
              class="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-(--muted)"
              @click="surprise"
            >
              <AppIcon name="shuffle" />Surprise me
            </button>
          </div>
          <SpeciesDetail
            v-if="selectedSpecies"
            :species="selectedSpecies"
            :region-name="regionName"
            @region="selectRegion"
            @species="view.species = $event"
          />

          <template v-else>
            <div
              v-if="filtering || view.region || savedOnly"
              class="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-(--muted)"
            >
              <span v-if="savedOnly">Saved in this browser</span>
              <a
                v-if="view.region"
                :href="regionLink(view.region)"
                target="_blank"
                rel="noopener"
                class="text-(--accent) hover:underline"
                >{{ regionName(view.region) }} on Wikipedia ↗</a
              >
              <a v-if="view.region" :href="otherAtlas" class="text-(--venom-accent) hover:underline"
                >This place in Venom Atlas ↗</a
              >
              <button v-if="filtering" class="text-(--accent) underline" @click="clearFilters">
                Clear filters
              </button>
              <button v-if="savedOnly" class="text-(--accent) underline" @click="browseSaved">
                Browse all
              </button>
            </div>
            <div
              v-if="!listed.length"
              class="space-y-2 rounded-xl bg-(--surface-2) p-6 text-center"
            >
              <h3 class="font-semibold">
                {{ savedOnly && !saved.size ? 'No saved species yet' : 'No matching species' }}
              </h3>
              <p class="text-sm text-(--muted)">
                {{
                  savedOnly && !saved.size
                    ? 'Tap the bookmark on a species to keep it here.'
                    : 'Try a different place or change your filters. Coverage is incomplete.'
                }}
              </p>
              <button class="py-2 text-sm font-semibold text-(--accent)" @click="resetAtlas">
                Browse all species
              </button>
            </div>
            <ul
              :class="
                gallery ? 'grid grid-cols-2 gap-3 max-[360px]:grid-cols-1' : '-mx-2 space-y-2'
              "
            >
              <li
                v-for="{ species, countryWide, introduced } in listed"
                :key="species.slug"
                class="relative min-w-0"
              >
                <button
                  type="button"
                  class="absolute right-1.5 top-1.5 z-10 grid size-9 place-items-center rounded-full bg-(--surface) shadow-sm ring-1 ring-(--line) hover:text-(--accent)"
                  :aria-label="'Save ' + species.name"
                  :aria-pressed="saved.has(species.slug)"
                  @click="toggle(species.slug)"
                >
                  <AppIcon
                    name="bookmark"
                    :class="{ 'fill-current text-(--accent)': saved.has(species.slug) }"
                  />
                </button>
                <SpeciesCard
                  :id="'species-' + species.slug"
                  :gallery="gallery"
                  :species="species"
                  :country-wide="countryWide"
                  :introduced="introduced"
                  @open="view.species = species.slug"
                />
              </li>
            </ul>
          </template>
          <a
            :href="otherAtlas"
            class="mt-4 block text-sm font-semibold text-(--venom-accent) md:hidden"
            >Explore Venom Atlas ↗</a
          >
          <!-- Phones pin a one-line version of this; here's the whole note. -->
          <p class="mt-6 text-[11px] leading-snug text-(--muted) md:hidden">{{ SAFETY_NOTE }}</p>
        </div>

        <!-- Phones: one line pinned to the bottom of the screen, so the safety note
           and the credit stay in view down the long list without eating it; the
           full note is a tap away and at the end of the list. Wider screens: the
           whole note, as the panel's last row. -->
        <footer
          class="sticky bottom-0 z-20 border-t border-(--line) bg-(--surface) px-4 py-1.5 text-[11px] leading-snug text-(--muted) md:static md:py-2"
        >
          <p class="max-md:hidden">{{ SAFETY_NOTE }}</p>
          <div class="flex flex-wrap items-center justify-between gap-x-3 md:mt-1">
            <InfoTip :text="SAFETY_NOTE" class="md:hidden">
              <span class="inline-flex items-center gap-1 whitespace-nowrap"
                ><AppIcon name="info" small />Not a foraging guide</span
              >
            </InfoTip>
            <span class="whitespace-nowrap"
              ><span class="max-[360px]:hidden">Made by </span
              ><a
                href="https://benjweaver.dev"
                target="_blank"
                rel="noopener"
                class="text-(--ink) hover:underline"
                >Ben Weaver</a
              >
              ·
              <a
                :href="SOURCE_URL"
                target="_blank"
                rel="noopener"
                class="text-(--ink) hover:underline"
                >Source</a
              ><span class="md:hidden">
                ·
                <a
                  :href="SUPPORT_URL"
                  target="_blank"
                  rel="noopener"
                  class="text-(--accent) hover:underline"
                  ><AppIcon
                    name="heart"
                    small
                    class="mr-0.5 inline fill-current align-[-1px]"
                  />Support</a
                ></span
              ></span
            >
            <a
              :href="SUPPORT_URL"
              target="_blank"
              rel="noopener"
              class="text-(--accent) hover:underline max-md:hidden"
              ><AppIcon name="heart" small class="mr-1 inline fill-current align-[-1px]" />Support
              this project</a
            >
          </div>
        </footer>
      </aside>
    </div>
  </div>
</template>
