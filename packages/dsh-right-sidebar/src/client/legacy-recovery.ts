/** Read-only feature recovery from retired browser snapshots; geometry is never imported. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'

const EXTERNAL_SESSION = '@dsh-external/dsh-right-sidebar/workbench/1'
const EXTERNAL_WORKSPACE = '@dsh-external/dsh-right-sidebar/workbench/workspace/2'
const NATIVE_WORKSPACE = 'dsh.sidebar-right.workspace.v2.'
const NATIVE_SESSION = 'dsh.sidebar-right.v1.'

/** Original location retained for explicit selection; it is not a new native identity. */
export interface LegacyFeatureLocation {
  readonly storageKey: string
  readonly scope: string
  readonly scopeKind: 'session' | 'workspace'
  readonly instanceId: string
}

/** Business data that a feature can reopen under a fresh native occurrence. */
export interface LegacyFeatureRecoveryEntry {
  readonly location: LegacyFeatureLocation
  /** Explicit saved source, or the documented source of a legacy Session snapshot. */
  readonly sourceSessionId?: SessionId
  /** Missing attribution requires a feature-authoritative or explicit source choice before opening. */
  readonly sourceAttribution: 'recorded' | 'legacy-session' | 'missing'
  readonly viewId: string
  readonly title: string
  readonly descriptor: unknown
}

/** A rejected archive entry remains untouched and available for manual recovery. */
export interface LegacyFeatureRecoveryIssue {
  readonly storageKey: string
  readonly scope?: string
  readonly reason: 'storage-unavailable' | 'invalid-json' | 'unsupported-format' | 'invalid-record' | 'descriptor-missing'
}

/** Read-only candidates and diagnostics; no invalid archive is treated as an empty active layout. */
export interface LegacyFeatureRecoveryScan {
  readonly entries: readonly LegacyFeatureRecoveryEntry[]
  readonly issues: readonly LegacyFeatureRecoveryIssue[]
}

/**
 * Read feature descriptors without changing original snapshots or draft buffers.
 * @param storage - browser storage from the connected installation; only read operations are accepted.
 * @returns explicit recovery candidates and rejected-record diagnostics; never a layout or automatic import.
 */
export function readLegacyFeatureRecovery(storage: Pick<Storage, 'length' | 'key' | 'getItem'>): LegacyFeatureRecoveryScan {
  const entries: LegacyFeatureRecoveryEntry[] = []
  const issues: LegacyFeatureRecoveryIssue[] = []
  const keys = new Set([EXTERNAL_SESSION, EXTERNAL_WORKSPACE])
  try {
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index)
      if (key?.startsWith(NATIVE_WORKSPACE) || key?.startsWith(NATIVE_SESSION)) keys.add(key)
    }
  } catch (_storageUnavailable) { issues.push({ storageKey: '', reason: 'storage-unavailable' }) }
  for (const storageKey of keys) {
    let raw: string | null
    try { raw = storage.getItem(storageKey) }
    catch (_storageUnavailable) { issues.push({ storageKey, reason: 'storage-unavailable' }); continue }
    if (raw === null) continue
    let value: unknown
    try { value = JSON.parse(raw) }
    catch (_invalidJson) { issues.push({ storageKey, reason: 'invalid-json' }); continue }
    const external = storageKey === EXTERNAL_SESSION || storageKey === EXTERNAL_WORKSPACE
    const scopeKind = storageKey === EXTERNAL_SESSION || storageKey.startsWith(NATIVE_SESSION) ? 'session' : 'workspace'
    const field = external ? scopeKind === 'session' ? 'sessions' : 'workspaces' : scopeKind === 'session' ? 'bySession' : 'byWorkspace'
    const expectedVersion = scopeKind === 'session' ? 1 : 2
    if (!record(value) || !record(value[field])) {
      issues.push({ storageKey, reason: 'unsupported-format' })
      continue
    }
    const version = value.version
    if (version !== expectedVersion && !(scopeKind === 'session' && !external && version === undefined)) {
      issues.push({ storageKey, reason: 'unsupported-format' })
      continue
    }
    for (const [scope, saved] of Object.entries(value[field])) {
      if (!record(saved)) { issues.push({ storageKey, scope, reason: 'invalid-record' }); continue }
      if (external) {
        const pending: unknown[] = [saved.root]
        while (pending.length > 0) {
          const node = pending.pop()
          if (!record(node)) { issues.push({ storageKey, scope, reason: 'invalid-record' }); continue }
          if (node.kind === 'split') { pending.push(node.second, node.first); continue }
          if (node.kind !== 'group' || !Array.isArray(node.instances)) { issues.push({ storageKey, scope, reason: 'invalid-record' }); continue }
          for (const instance of node.instances) add(instance, storageKey, scope, scopeKind, entries, issues)
        }
      } else {
        if (!record(saved.layout) || !record(saved.layout.tabs) || !record(saved.tabState)) continue
        for (const [tabId, tab] of Object.entries(saved.layout.tabs)) {
          const state = saved.tabState[tabId]
          if (!record(tab) || !record(state) || !record(state.descriptor)) continue
          const envelope = state.descriptor
          if (!('instanceId' in envelope)) continue // Native builtin recovery belongs to its content provider.
          add({ id: envelope.instanceId, viewId: tab.kind, title: tab.title,
            sourceSessionId: state.sourceSessionId, restoreDescriptor: envelope.descriptor },
          storageKey, scope, scopeKind, entries, issues)
        }
      }
    }
  }
  return { entries, issues }
}

function add(value: unknown, storageKey: string, scope: string, scopeKind: 'session' | 'workspace',
  entries: LegacyFeatureRecoveryEntry[], issues: LegacyFeatureRecoveryIssue[]): void {
  if (!record(value) || !nonempty(value.id) || !nonempty(value.viewId) || typeof value.title !== 'string'
    || value.sourceSessionId !== undefined && !nonempty(value.sourceSessionId)) {
    issues.push({ storageKey, scope, reason: 'invalid-record' })
    return
  }
  if (value.restoreDescriptor === undefined) {
    issues.push({ storageKey, scope, reason: 'descriptor-missing' })
    return
  }
  const source = value.sourceSessionId ?? (scopeKind === 'session' && scope !== '' ? scope : undefined)
  entries.push({ location: { storageKey, scope, scopeKind, instanceId: value.id },
    ...(source === undefined ? {} : { sourceSessionId: source as SessionId }),
    sourceAttribution: value.sourceSessionId !== undefined ? 'recorded' : source === undefined ? 'missing' : 'legacy-session',
    viewId: value.viewId, title: value.title, descriptor: value.restoreDescriptor })
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function nonempty(value: unknown): value is string { return typeof value === 'string' && value.length > 0 }
