<script setup lang="ts">
import { ref } from 'vue'
import type { Species } from '@/data/schema'
import { GROUP_LABELS } from '@/data/taxonomy'
import { harmfulIf } from '@/lib/routes'

import DangerBadge from './DangerBadge.vue'

const failed = ref(false)
defineProps<{ gallery: boolean; species: Species; countryWide?: boolean; introduced?: boolean }>()
defineEmits<{ open: [] }>()
</script>

<template>
  <button
    type="button"
    class="group flex h-full w-full rounded-xl text-left transition-colors hover:bg-(--surface-2) focus-visible:outline-(--accent)"
    :class="gallery ? 'flex-col overflow-hidden ring-1 ring-(--line)' : 'gap-3 p-2'"
    @click="$emit('open')"
  >
    <div
      class="grid shrink-0 place-items-center overflow-hidden bg-(--surface-2)"
      :class="gallery ? 'aspect-[3/2] w-full' : 'size-20 rounded-lg'"
    >
      <img
        v-if="species.image && !failed"
        :src="species.image.src"
        alt=""
        loading="lazy"
        class="size-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105"
        @error="failed = true"
      />
      <span
        v-else
        class="text-center font-serif text-xl italic text-(--muted)"
        aria-hidden="true"
        >{{
          species.scientificName
            .split(' ')
            .map((word) => word[0])
            .join(' · ')
        }}</span
      >
    </div>
    <div class="flex min-w-0 flex-1 flex-col" :class="gallery ? 'w-full p-2.5' : 'pr-10'">
      <span class="mb-1 text-[10px] font-bold tracking-widest text-(--accent) uppercase">{{
        GROUP_LABELS[species.group]
      }}</span>
      <h3
        class="mb-1 font-serif text-lg font-bold leading-tight tracking-tight [overflow-wrap:anywhere]"
      >
        {{ species.name }}
      </h3>
      <p class="truncate text-xs text-(--muted) italic">{{ species.scientificName }}</p>
      <DangerBadge :level="species.danger" class="mt-2" />
      <p v-if="!gallery" class="mt-1 line-clamp-2 text-sm text-(--muted)">{{ species.summary }}</p>
      <p class="mt-1 text-[11px] text-(--muted)">
        {{ harmfulIf(species.exposure.routes)
        }}<span v-if="species.aquatic" class="font-medium text-(--map-records)">
          · {{ species.aquatic === 'marine' ? 'in the sea' : 'in rivers and lakes' }}</span
        ><span v-if="introduced" class="font-medium text-(--introduced-ink)">
          · introduced here</span
        >
      </p>
      <p v-if="countryWide" class="mt-1 text-[11px] text-(--muted)">
        Recorded country-wide — not broken down by state
      </p>
    </div>
  </button>
</template>
