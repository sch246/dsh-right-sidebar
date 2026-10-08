/** Read-only recovery of feature data while leaving retired layout geometry and drafts untouched. */
import { describe, expect, it } from 'vitest'
import { readLegacyFeatureRecovery } from '../packages/dsh-right-sidebar/src/client/legacy-recovery.ts'

const sessionKey = '@dsh-external/dsh-right-sidebar/workbench/1'
const workspaceKey = '@dsh-external/dsh-right-sidebar/workbench/workspace/2'
const descriptor = { format: 1, ref: { sessionId: 'child', sourceId: 'files', resourceId: '/draft.txt' } }
const instance = { id: 'retired-uuid', viewId: 'viewer', title: 'Draft', restoreDescriptor: descriptor }
const group = (instances = [instance]) => ({ kind: 'group', instances })
function storage(records: Record<string, string>) {
  const keys = Object.keys(records)
  return { length: keys.length, key: (index: number) => keys[index] ?? null, getItem: (key: string) => records[key] ?? null }
}

describe('explicit legacy feature recovery', () => {
  it('preserves recorded child source and descriptor without importing split geometry or writing storage', () => {
    const records = { [workspaceKey]: JSON.stringify({ version: 2, workspaces: { workspace: { root: {
      kind: 'split', ratio: -100, axis: 'retired-geometry', first: group([{ ...instance, sourceSessionId: 'child' }]), second: group([]),
    } } } }) }
    const before = { ...records }
    const result = readLegacyFeatureRecovery(storage(records))
    expect(result.issues).toEqual([])
    expect(result.entries).toEqual([{ location: { storageKey: workspaceKey, scope: 'workspace', scopeKind: 'workspace', instanceId: 'retired-uuid' },
      sourceSessionId: 'child', sourceAttribution: 'recorded', viewId: 'viewer', title: 'Draft', descriptor }])
    expect(records).toEqual(before)
    expect(result.entries[0]).not.toHaveProperty('root')
    expect(result.entries[0]).not.toHaveProperty('tabId')
  })

  it('retains missing workspace attribution and derives only a documented legacy Session source', () => {
    const records = {
      [workspaceKey]: JSON.stringify({ version: 2, workspaces: { workspace: { root: group() } } }),
      [sessionKey]: JSON.stringify({ version: 1, sessions: { original: { root: group() } } }),
    }
    const result = readLegacyFeatureRecovery(storage(records))
    const missing = result.entries.find(entry => entry.location.scopeKind === 'workspace')!
    const original = result.entries.find(entry => entry.location.scopeKind === 'session')!
    expect(missing.sourceAttribution).toBe('missing')
    expect(missing.sourceSessionId).toBeUndefined()
    expect(original.sourceAttribution).toBe('legacy-session')
    expect(original.sourceSessionId).toBe('original')
    // A feature may validate descriptor.ref; the generic codec never guesses it or the selected Session.
    expect(original.descriptor).toEqual(descriptor)
  })

  it('extracts original native workspace envelopes and ignores builtin addresses and the new namespace', () => {
    const key = 'dsh.sidebar-right.workspace.v2.workspace'
    const surface = { layout: { tabs: {
      tab1: { kind: 'viewer', title: 'Draft' }, tab2: { kind: 'browser', title: 'Browser' },
    } }, tabState: {
      tab1: { sourceSessionId: 'child', descriptor: { instanceId: 'retired-uuid', descriptor } },
      tab2: { sourceSessionId: 'root' },
    } }
    const records = {
      [key]: JSON.stringify({ version: 2, byWorkspace: { workspace: surface } }),
      'dsh.sidebar-right.group.v2.workspace': 'not a recovery source',
    }
    const result = readLegacyFeatureRecovery(storage(records))
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]).toMatchObject({ sourceSessionId: 'child', descriptor, location: { storageKey: key, instanceId: 'retired-uuid' } })
    expect(result.issues).toEqual([])
  })

  it('reports malformed data and keeps other recoverable records and all original bytes', () => {
    const records = {
      [sessionKey]: '{incomplete',
      [workspaceKey]: JSON.stringify({ version: 2, workspaces: { workspace: { root: group([
        { ...instance, sourceSessionId: 12 }, { ...instance, id: 'missing', restoreDescriptor: undefined }, instance,
      ]) } } }),
      'dsh.sidebar-right.v1.future': JSON.stringify({ version: 99, bySession: {} }),
    }
    const before = { ...records }
    const result = readLegacyFeatureRecovery(storage(records))
    expect(result.entries).toHaveLength(1)
    expect(result.issues.map(issue => issue.reason)).toEqual(['invalid-json', 'invalid-record', 'descriptor-missing', 'unsupported-format'])
    expect(records).toEqual(before)
  })

  it('reports unavailable storage instead of presenting failure as an empty active layout', () => {
    const result = readLegacyFeatureRecovery({ get length() { throw new Error('Storage denied') }, key: () => null, getItem: () => null })
    expect(result.entries).toEqual([])
    expect(result.issues).toEqual([{ storageKey: '', reason: 'storage-unavailable' }])
  })
})
