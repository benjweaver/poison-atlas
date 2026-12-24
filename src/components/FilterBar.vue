<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import type { Facet } from '@/lib/url-state'
import {
  ROUTES,
  ROUTE_LABELS,
  ANIMALS,
  ANIMAL_LABELS,
  GROUP_LABELS,
  type Danger,
  type Group,
} from '@/data/taxonomy'

const facet = defineModel<Facet>('facet', { required: true })
const props = defineProps<{ available: Group[] }>()
const groups = defineModel<Group[]>('groups', { required: true })
const query = defineModel<string>('query', { required: true })
const minDanger = defineModel<Danger>('minDanger', { required: true })

// A minimum rather than a pick-list: people want "the dangerous ones", not
// "exactly level 3". Short labels, because the menu shares a row with search.
const DANGER_OPTIONS: { value: Danger; label: string }[] = [
  { value: 1, label: 'Any danger' },
  { value: 2, label: 'Significant+' },
  { value: 3, label: 'Serious+' },
  { value: 4, label: 'Potentially fatal+' },
  { value: 5, label: 'Extremely dangerous' },
]

function toggle(group: Group) {
  groups.value = groups.value.includes(group)
    ? groups.value.filter((g) => g !== group)
    : props.available.filter((g) => g === group || groups.value.includes(g))
}
</script>

<template>
  <div class="space-y-2">
    <label
      class="flex items-center gap-2 rounded-lg bg-(--surface-2) px-3 ring-1 ring-(--line) focus-within:ring-2 focus-within:ring-(--accent)"
    >
      <AppIcon name="search" class="text-(--muted)" />
      <input
        v-model.trim="query"
        type="search"
        placeholder="Search names, toxins, or lookalikes…"
        aria-label="Search species"
        class="min-w-0 flex-1 bg-transparent py-2 text-base md:text-sm outline-none placeholder:text-(--muted)"
      />
    </label>
    <div class="grid grid-cols-2 gap-2">
      <select
        v-model="facet"
        aria-label="Exposure or animal"
        class="min-w-0 rounded-lg bg-(--surface) px-2 py-2 text-base md:text-sm ring-1 ring-(--line) outline-none focus:ring-2 focus:ring-(--accent)"
        :class="facet ? 'text-(--accent)' : 'text-(--muted)'"
      >
        <option value="">Exposure or pet</option>
        <optgroup label="Exposure">
          <option v-for="r in ROUTES" :key="r" :value="r">{{ ROUTE_LABELS[r] }}</option>
        </optgroup>
        <optgroup label="Cited animal risks">
          <option v-for="animal in ANIMALS" :key="animal" :value="animal">
            Risk to {{ ANIMAL_LABELS[animal] }}
          </option>
        </optgroup>
      </select>
      <select
        v-model.number="minDanger"
        aria-label="Minimum danger"
        class="min-w-0 rounded-lg bg-(--surface) px-2 py-2 text-base md:text-sm ring-1 ring-(--line) outline-none focus:ring-2 focus:ring-(--accent)"
        :class="minDanger > 1 ? 'text-(--accent)' : 'text-(--muted)'"
      >
        <option v-for="o in DANGER_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
    </div>
    <!-- Phones: one row that scrolls sideways (fading at the edge to show there's
         more), instead of three rows of chips. -->
    <div
      class="flex flex-wrap gap-1.5 max-md:-mx-4 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-4 max-md:py-0.5 max-md:[mask-image:linear-gradient(to_right,black_88%,transparent)] max-md:[scrollbar-width:none]"
      role="group"
      aria-label="Filter by group"
    >
      <button
        v-for="group in available"
        :key="group"
        type="button"
        :aria-pressed="groups.includes(group)"
        class="shrink-0 rounded-full px-2.5 py-1 text-xs ring-1 transition-colors"
        :class="
          groups.includes(group)
            ? 'bg-(--accent) text-(--on-accent) ring-(--accent)'
            : 'text-(--muted) ring-(--line) hover:text-(--ink)'
        "
        @click="toggle(group)"
      >
        {{ GROUP_LABELS[group] }}
      </button>
      <button
        v-if="groups.length"
        type="button"
        class="shrink-0 px-1 text-xs text-(--muted) underline hover:text-(--ink) max-md:order-first"
        @click="groups = []"
      >
        Clear
      </button>
    </div>
  </div>
</template>
