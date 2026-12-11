<template>
  <div v-if="visible" class="recent-overlay" @mousedown.self="close">
    <div
      class="recent-picker"
      role="dialog"
      aria-modal="true"
      :aria-label="$t('recentProjects.title')"
      @keydown="onKeyDown"
    >
      <div class="recent-search">
        <input
          ref="search"
          v-model="query"
          type="text"
          :placeholder="$t('recentProjects.searchPlaceholder')"
          spellcheck="false"
          autocomplete="off"
        />
      </div>

      <div ref="list" class="recent-list" role="listbox">
        <div
          v-for="(p, i) in filtered"
          :key="p.path"
          class="recent-row"
          :class="{ selected: i === selectedIndex }"
          role="option"
          :aria-selected="i === selectedIndex"
          :title="p.path"
          @mousemove="selectedIndex = i"
          @click="openProject(p, $event.metaKey || $event.ctrlKey)"
        >
          <i class="pi pi-folder recent-icon"></i>
          <div class="recent-text">
            <span class="recent-name">{{ p.name }}</span>
            <span class="recent-path">{{ p.displayPath || p.path }}</span>
          </div>
          <button
            type="button"
            class="recent-remove"
            :title="$t('recentProjects.remove')"
            :aria-label="$t('recentProjects.remove')"
            @click.stop="removeProject(p)"
          >
            <i class="pi pi-times"></i>
          </button>
        </div>
        <div v-if="filtered.length === 0" class="recent-empty">
          {{ projects.length === 0 ? $t('recentProjects.empty') : $t('recentProjects.noMatch') }}
        </div>
      </div>

      <div class="recent-footer">
        <button
          v-if="projects.length > 0"
          type="button"
          class="recent-clear"
          @click="clearProjects"
        >
          {{ $t('recentProjects.clear') }}
        </button>
        <span class="recent-hints">
          <span><kbd>↵</kbd> {{ $t('recentProjects.open') }}</span>
          <span
            ><kbd>{{ modKey }}↵</kbd> {{ $t('recentProjects.openInNewWindow') }}</span
          >
        </span>
      </div>
    </div>
  </div>
</template>

<script>
import { useRecentProjects, filterRecentProjects } from '../composables/useRecentProjects'

// File > Open Recent… — a search-as-you-type picker of recently opened project folders, in the
// style of Zed's recent projects picker. Enter opens in this window (which asks before replacing
// unsaved work), Cmd/Ctrl+Enter opens in a new window, Esc closes. The current folder is left
// out, since it's already open here.
export default {
  name: 'RecentProjectsPicker',
  props: {
    visible: { type: Boolean, default: false },
    currentProjectDir: { type: String, default: '' }
  },
  emits: ['update:visible', 'open'],
  setup() {
    const recent = useRecentProjects()
    return { recent }
  },
  data() {
    return { query: '', selectedIndex: 0 }
  },
  computed: {
    projects() {
      return this.recent.projects.value.filter(p => p.path !== this.currentProjectDir)
    },
    filtered() {
      return filterRecentProjects(this.projects, this.query)
    },
    modKey() {
      return /mac/i.test(navigator.platform) ? '⌘' : 'Ctrl+'
    }
  },
  watch: {
    visible: {
      immediate: true,
      async handler(isVisible) {
        if (!isVisible) return
        this.query = ''
        this.selectedIndex = 0
        this.$nextTick(() => this.$refs.search?.focus())
        await this.recent.refresh()
      }
    },
    query() {
      this.selectedIndex = 0
    }
  },
  methods: {
    close() {
      this.$emit('update:visible', false)
    },
    openProject(project, inNewWindow = false) {
      if (!project) return
      this.close()
      if (inNewWindow) this.recent.openInNewWindow(project.path)
      else this.$emit('open', project.path)
    },
    async removeProject(project) {
      await this.recent.remove(project.path)
      this.selectedIndex = Math.min(this.selectedIndex, Math.max(0, this.filtered.length - 1))
      this.$refs.search?.focus()
    },
    async clearProjects() {
      await this.recent.clear()
      this.$refs.search?.focus()
    },
    moveSelection(delta) {
      const n = this.filtered.length
      if (n === 0) return
      this.selectedIndex = (this.selectedIndex + delta + n) % n
      this.$nextTick(() => {
        this.$refs.list?.querySelectorAll('.recent-row')[this.selectedIndex]?.scrollIntoView?.({
          block: 'nearest'
        })
      })
    },
    onKeyDown(event) {
      // Keep picker keys away from the canvas's window-level shortcuts.
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        this.close()
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        this.moveSelection(1)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        this.moveSelection(-1)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        this.openProject(this.filtered[this.selectedIndex], event.metaKey || event.ctrlKey)
      }
    }
  }
}
</script>

<style scoped>
.recent-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-top: 12vh;
}

/* Panel styled like the Circuits menu (AllCircuitsMenu) so the two pickers match */
.recent-picker {
  width: min(520px, calc(100vw - 32px));
  background: var(--color-panel-bg);
  border: 1px solid var(--color-border-medium);
  border-radius: 10px;
  box-shadow: var(--shadow-large);
  overflow: hidden;
  font-family: inherit;
}

.recent-search {
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border-light);
}
.recent-search input {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 14px;
  font-family: inherit;
}

.recent-list {
  max-height: 340px;
  overflow-y: auto;
  padding: 6px;
}

.recent-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
}
.recent-row.selected {
  background: var(--color-component-hover-fill);
}

.recent-icon {
  font-size: 14px;
  color: var(--color-text-muted);
  flex: none;
}

.recent-text {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}
.recent-name,
.recent-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.recent-name {
  font-size: 13px;
  color: var(--color-text-primary);
}
.recent-path {
  font-size: 11.5px;
  color: var(--color-text-muted);
}

.recent-remove {
  flex: none;
  visibility: hidden;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}
.recent-remove .pi {
  font-size: 10px;
}
.recent-row.selected .recent-remove {
  visibility: visible;
}
.recent-remove:hover {
  color: var(--color-text-primary);
  background: var(--color-border-light);
}

.recent-empty {
  padding: 16px 8px;
  text-align: center;
  font-size: 12px;
  color: var(--color-text-muted);
}

.recent-footer {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 7px 12px;
  border-top: 1px solid var(--color-border-light);
  font-size: 11.5px;
  color: var(--color-text-muted);
}
.recent-clear {
  border: none;
  background: transparent;
  padding: 0;
  color: var(--color-text-muted);
  font-size: inherit;
  font-family: inherit;
  cursor: pointer;
}
.recent-clear:hover {
  color: var(--color-text-primary);
  text-decoration: underline;
}
.recent-hints {
  display: flex;
  gap: 12px;
  margin-left: auto;
}
.recent-hints kbd {
  font-family: inherit;
  font-size: 11px;
  padding: 0 4px;
  border: 1px solid var(--color-border-light);
  border-radius: 4px;
  color: var(--color-text-secondary);
}
</style>
