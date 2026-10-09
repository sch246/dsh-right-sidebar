/** Retired layout caches have distinct keys from current native groups and document drafts. */
const EXTERNAL_KEYS = new Set([
  '@dsh-external/dsh-right-sidebar/workbench/1',
  '@dsh-external/dsh-right-sidebar/workbench/workspace/2',
])
const NATIVE_PREFIXES = ['dsh.sidebar-right.v1.', 'dsh.sidebar-right.workspace.v2.']

/**
 * Discard retired layout caches without decoding their feature descriptors.
 * @param storage - browser cache storage; current group and draft namespaces remain outside this selection.
 */
export function discardLegacySidebarCache(storage: Pick<Storage, 'length' | 'key' | 'removeItem'>): void {
  for (let index = storage.length - 1; index >= 0; index--) {
    const key = storage.key(index)
    if (key !== null && (EXTERNAL_KEYS.has(key) || NATIVE_PREFIXES.some(prefix => key.startsWith(prefix)))) {
      storage.removeItem(key)
    }
  }
}
