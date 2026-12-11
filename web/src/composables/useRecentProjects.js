import { ref } from 'vue'

/**
 * Filter recent projects by a search query. Every whitespace-separated term must appear
 * (case-insensitively) in the folder name or its path. Keeps recency order.
 */
export function filterRecentProjects(projects, query) {
  const terms = (query || '').toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return projects
  return projects.filter(p => {
    const haystack = `${p.name}\n${p.displayPath || p.path}`.toLowerCase()
    return terms.every(term => haystack.includes(term))
  })
}

/**
 * Controller for the Open Recent picker. The list itself lives in the Electron main process
 * (shared by all windows, persisted across runs); this fetches and edits it over the preload
 * API. In the browser there are no project folders, so the list is always empty.
 */
export function useRecentProjects(api = typeof window !== 'undefined' ? window.electronAPI : null) {
  const projects = ref([])
  const isAvailable = !!api?.listRecentProjects

  async function refresh() {
    projects.value = isAvailable ? (await api.listRecentProjects()) || [] : []
  }

  async function remove(dirPath) {
    if (!isAvailable) return
    projects.value = (await api.removeRecentProject(dirPath)) || []
  }

  async function clear() {
    if (!isAvailable) return
    projects.value = (await api.clearRecentProjects()) || []
  }

  function openInNewWindow(dirPath) {
    return api?.openProjectInNewWindow?.(dirPath)
  }

  return { projects, isAvailable, refresh, remove, clear, openInNewWindow }
}
