<script setup lang="ts">
import { computed, ref, nextTick } from 'vue'
import type { Species } from '@/data/schema'
import { findPlaces, type Place } from '@/lib/places'
import { speciesIn, countryOf, isSubdivision } from '@/lib/regions'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ places: Place[]; counts: Map<string, number>; species: Species[] }>()
const emit = defineEmits<{ select: [code: string] }>()
const countries = computed(
  () => new Map(props.places.filter((p) => !isSubdivision(p.code)).map((p) => [p.code, p.name])),
)
const query = ref('')
const open = ref(false)
const input = ref<HTMLInputElement>()
const active = ref(-1)
const results = computed(() =>
  findPlaces(props.places, query.value, props.counts).map((p) => ({
    ...p,
    parent: isSubdivision(p.code) ? countries.value.get(countryOf(p.code)) : null,
    count: isSubdivision(p.code)
      ? speciesIn(props.species, p.code).length
      : (props.counts.get(p.code) ?? 0),
  })),
)
function close() {
  open.value = false
  query.value = ''
  active.value = -1
  input.value?.blur()
}
function choose(index: number) {
  const place = results.value[index]
  if (place) {
    emit('select', place.code)
    close()
  }
}
async function move(step: number) {
  const n = results.value.length
  if (!n) return
  active.value = active.value < 0 ? (step === 1 ? 0 : n - 1) : (active.value + step + n) % n
  await nextTick()
  document.getElementById('result-' + active.value)?.scrollIntoView({ block: 'nearest' })
}
</script>
<template>
  <div
    class="relative z-30 bg-(--surface) px-3 pb-2 pt-1 md:absolute md:left-5 md:top-5 md:w-[min(19rem,calc(100%-5rem))] md:bg-transparent md:p-0"
  >
    <div
      class="flex items-center gap-2 rounded-xl bg-(--surface) px-3 md:shadow-md ring-1 ring-(--line) focus-within:ring-2 focus-within:ring-(--accent)"
    >
      <AppIcon name="pin" class="text-(--accent)" />
      <input
        ref="input"
        v-model="query"
        class="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-(--muted) md:text-sm"
        role="combobox"
        aria-label="Find a country, state, or province"
        placeholder="Find a country or state"
        autocomplete="off"
        aria-controls="place-results"
        aria-autocomplete="list"
        :aria-expanded="open"
        :aria-activedescendant="active >= 0 ? 'result-' + active : undefined"
        @focus="open = true"
        @input="active = -1"
        @blur="close"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="choose(Math.max(0, active))"
        @keydown.esc.stop.prevent="close"
      />
      <button
        v-if="open"
        aria-label="Close place search"
        class="p-2"
        tabindex="-1"
        @mousedown.prevent
        @click="close"
      >
        <AppIcon name="close" />
      </button>
    </div>
    <div
      v-show="open"
      class="absolute inset-x-3 mt-2 md:inset-x-0 overflow-hidden rounded-xl bg-(--surface) shadow-lg ring-1 ring-(--line)"
      @mousedown.prevent
    >
      <p class="px-3 py-2 text-xs font-semibold text-(--muted)" role="status">
        {{
          !results.length
            ? 'No matching places'
            : query.trim()
              ? 'Places · matching species'
              : 'Countries with the most matches'
        }}
      </p>
      <ul
        id="place-results"
        role="listbox"
        aria-label="Places"
        class="max-h-[min(52svh,24rem)] overflow-auto overscroll-contain"
      >
        <li
          v-for="(p, i) in results"
          :id="'result-' + i"
          :key="p.code"
          role="option"
          :aria-selected="i === active"
          class="flex min-h-11 cursor-pointer items-center justify-between gap-1 px-3 py-2 text-sm hover:bg-(--surface-2)"
          :class="{ 'bg-(--surface-2)': i === active }"
          @click="choose(i)"
        >
          <span
            >{{ p.name
            }}<span v-if="p.parent" class="block text-xs text-(--muted)">{{ p.parent }}</span></span
          >
          <span class="font-semibold tabular-nums text-(--accent)"
            >{{ p.count }}<span class="sr-only"> matching species</span></span
          >
        </li>
      </ul>
    </div>
  </div>
</template>
