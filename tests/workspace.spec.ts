/** Public workspace binding, descriptor persistence and navigation races. */
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { RightSidebarWorkspaceId, RightSidebarSessionId } from '../packages/dsh-right-sidebar/src/client/contract'
import { RightSidebarRuntime } from '../packages/dsh-right-sidebar/src/client/service'

const a = 'workspace-a' as RightSidebarWorkspaceId
const b = 'workspace-b' as RightSidebarWorkspaceId
const owners: RightSidebarRuntime[] = []
let original: Map<string, string>
beforeEach(() => {
  original = new Map(Object.keys(localStorage).map(key => [key, localStorage.getItem(key)!]))
  localStorage.clear()
})
afterEach(() => {
  for (const runtime of owners.splice(0)) runtime.dispose()
  localStorage.clear()
  for (const [key, value] of original) localStorage.setItem(key, value)
  vi.restoreAllMocks()
})

function fixture() {
  const reveal = vi.fn()
  const ctx = {
    on: () => () => {},
    slots: { entries: () => [{ options: { id: 'editor' } }] },
    layout: { selectDetailsWorkspace: vi.fn(), openDetails: reveal, releaseDetails: vi.fn() },
    workspaces: { list: { getSnapshot: () => ({ items: [{ workspaceId: a, sessionIds: ['s-a', 's-a2'] }, { workspaceId: b, sessionIds: ['s-b'] }] }) } },
  } as Context
  const runtime = new RightSidebarRuntime(ctx)
  owners.push(runtime)
  runtime.selectWorkspace(a)
  const face = () => runtime.workbenchViews.getSnapshot().find(view => view.workspaceId === runtime.currentWorkspace.getSnapshot())!.face
  return { runtime, reveal, face }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

describe('workspace workbench', () => {
  it('keeps binding, instances, close callbacks and group history on same-workspace Session changes', async () => {
    const { runtime, face } = fixture()
    const emptyGroup = runtime.getActiveGroup(a)
    expect(emptyGroup).toBeTruthy()
    const closed = vi.fn()
    await runtime.openInstance(a, { id: 'one', viewId: 'editor', title: 'One', restoreDescriptor: { sourceSessionId: 's-a', draft: 'keep' }, onClosed: closed })
    await runtime.openInstance(a, { id: 'two', viewId: 'editor', title: 'Two' })
    const source = face()
    const group = runtime.getInstanceGroup(a, 'one')
    expect(runtime.getActiveGroup(a)).toBe(emptyGroup)
    const navigation = runtime.beginNavigation(a)
    runtime.selectWorkspace(a)
    expect(face()).toBe(source)
    expect(navigation.current()).toBe(true)
    expect(runtime.getNavigation(a, group).canGoBack).toBe(true)
    expect(closed).not.toHaveBeenCalled()
    runtime.selectWorkspace(b)
    expect(navigation.current()).toBe(false)
    expect(() => source.activateInstance('one')).toThrow('binding is not mounted')
    expect(() => runtime.activateInstance(a, 'one')).toThrow('does not match')
    runtime.selectWorkspace(a)
    expect(runtime.getInstanceGroup(a, 'one')).toBe(group)
    expect(runtime.getNavigation(a, group).canGoBack).toBe(true)
  })

  it('preserves the destination when a late preview decision is superseded and honors close vetoes', async () => {
    const { runtime, face, reveal } = fixture()
    const decision = deferred<boolean>()
    await runtime.openInstance(a, { id: 'preview', viewId: 'editor', title: 'Preview', onClose: () => decision.promise }, { preview: true })
    const old = runtime.openInstance(a, { id: 'late', viewId: 'editor', title: 'Late' }, { preview: true })
    const rejected = expect(old).rejects.toMatchObject({ code: 'superseded' })
    await runtime.openInstance(a, { id: 'new', viewId: 'editor', title: 'New' })
    decision.resolve(false)
    await rejected
    const snapshot = face().hooks.workbench.getSnapshot()
    expect(snapshot.root.kind).toBe('group')
    if (snapshot.root.kind !== 'group') throw new Error('expected group')
    expect(snapshot.root.activeInstanceId).toBe('new')
    expect(snapshot.root.instances.map(instance => instance.id)).toEqual(['preview', 'new'])
    expect(reveal).toHaveBeenCalledTimes(2)
    await expect(runtime.openInstance(a, { id: 'vetoed', viewId: 'editor', title: 'Vetoed' }, { preview: true })).rejects.toMatchObject({ code: 'preview-vetoed' })
    expect(reveal).toHaveBeenCalledTimes(2)
  })

  it('commits prepared navigation once and protects focus after interaction', async () => {
    const { runtime, face, reveal } = fixture()
    await runtime.openInstance(a, { id: 'one', viewId: 'editor', title: 'One', restoreDescriptor: { line: 1 } })
    const request = runtime.beginNavigation(a)
    face().noteInteraction()
    const apply = vi.fn()
    expect(request.commit('one', { descriptor: { line: 2 } }, apply)).toBe(true)
    expect(request.commit('one', { descriptor: { line: 3 } }, apply)).toBe(false)
    expect(apply).toHaveBeenCalledOnce()
    expect(face().takeFocusRequest()).toBeUndefined()
    expect(reveal).toHaveBeenCalledTimes(2)
    const cancelled = runtime.beginNavigation(a)
    runtime.selectWorkspace(b)
    expect(cancelled.commit('one', { descriptor: {} }, apply)).toBe(false)
    expect(apply).toHaveBeenCalledOnce()
  })

  it('requires explicit selection among old layouts and retains originals and draft identifiers', async () => {
    const first = fixture()
    await first.runtime.openInstance(a, { id: 'draft-id', viewId: 'editor', title: 'Saved', restoreDescriptor: { sourceSessionId: 's-a', draftKey: 'draft-id' } })
    const stored = JSON.parse(localStorage.getItem('@dsh-external/dsh-right-sidebar/workbench/workspace/2')!)
    const legacy = JSON.stringify({ version: 1, sessions: { 's-a': stored.workspaces[a], 's-a2': stored.workspaces[a] } })
    localStorage.setItem('@dsh-external/dsh-right-sidebar/workbench/1', legacy)
    localStorage.removeItem('@dsh-external/dsh-right-sidebar/workbench/workspace/2')
    first.runtime.dispose()
    const next = fixture()
    expect(next.runtime.listLegacyLayouts(a)).toEqual(['s-a', 's-a2'])
    expect(next.face().hooks.workbench.getSnapshot().root.kind).toBe('group')
    expect(() => next.runtime.getInstanceGroup(a, 'draft-id')).toThrow('not open')
    next.runtime.importLegacyLayout(a, 's-a2' as RightSidebarSessionId)
    expect(next.runtime.getInstanceGroup(a, 'draft-id')).toBeTruthy()
    const root = next.face().hooks.workbench.getSnapshot().root
    if (root.kind !== 'group') throw new Error('expected group')
    expect(root.instances[0].sourceSessionId).toBe('s-a2')
    expect(localStorage.getItem('@dsh-external/dsh-right-sidebar/workbench/1')).toBe(legacy)
    expect(localStorage.getItem('@dsh-external/dsh-right-sidebar/workbench/workspace/2')).toContain('draft-id')
    expect(() => next.runtime.importLegacyLayout(a, 's-a' as RightSidebarSessionId)).toThrow('empty workspace')
  })
})


describe('content-provider membership projection', () => {
  it('publishes source Session and group moves from the sole tree and empties membership on disposal', async () => {
    const { runtime, face } = fixture()
    const seen = vi.fn()
    runtime.instances.subscribe(seen)
    await runtime.openInstance(a, { id: 'native-one', viewId: 'editor', title: 'Native', sourceSessionId: 's-a' as RightSidebarSessionId, restoreDescriptor: { address: 'origin' } })
    const before = runtime.instances.getSnapshot()
    expect(runtime.instances.getSnapshot()).toBe(before)
    expect(before[0]).toMatchObject({ workspaceId: a, sourceSessionId: 's-a', id: 'native-one', active: true, descriptor: { address: 'origin' } })
    const group = before[0].groupId
    await runtime.openInstance(a, { id: 'other', viewId: 'editor', title: 'Other' })
    face().moveInstance('native-one', { groupId: group, direction: 'right' })
    const moved = runtime.instances.getSnapshot().find(row => row.id === 'native-one')!
    expect(moved.groupId).not.toBe(group)
    expect(moved.sourceSessionId).toBe('s-a')
    runtime.selectWorkspace(a)
    expect(runtime.instances.getSnapshot().find(row => row.id === 'native-one')).toBe(moved)
    runtime.dispose()
    expect(runtime.instances.getSnapshot()).toEqual([])
    expect(seen).toHaveBeenCalled()
  })
})

/** Replacement commits retain the old occurrence until every close decision succeeds. */
describe('atomic occurrence replacement', () => {
  it('replaces at the same strip index with one membership publication and one old close notification', async () => {
    const { runtime, face } = fixture()
    const closed = vi.fn()
    await runtime.openInstance(a, { id: 'before', viewId: 'editor', title: 'Before' })
    await runtime.openInstance(a, { id: 'old', viewId: 'editor', title: 'Old', onClosed: closed })
    await runtime.openInstance(a, { id: 'after', viewId: 'editor', title: 'After' })
    const group = runtime.getInstanceGroup(a, 'old')
    const seen: string[][] = []
    runtime.instances.subscribe(() => seen.push(runtime.instances.getSnapshot().map(row => row.id)))
    const navigation = runtime.beginNavigation(a, { sourceInstanceId: 'old' })
    face().noteInteraction()
    await expect(runtime.openInstance(a, { id: 'new', viewId: 'editor', title: 'New', restoreDescriptor: { draft: 'new' } }, { replaceInstanceId: 'old', navigation })).resolves.toBe(group)
    expect(seen).toEqual([['before', 'new', 'after']])
    expect(face().takeFocusRequest()).toBeUndefined()
    expect(closed).toHaveBeenCalledOnce()
    expect(runtime.instances.getSnapshot().find(row => row.id === 'new')).toMatchObject({ active: true, descriptor: { draft: 'new' } })
    expect(localStorage.getItem('@dsh-external/dsh-right-sidebar/workbench/workspace/2')).not.toContain('"id":"old"')
    runtime.selectWorkspace(b)
    runtime.selectWorkspace(a)
    expect(runtime.instances.getSnapshot().map(row => row.id)).toEqual(['before', 'new', 'after'])
  })

  it.each(['veto', 'error', 'abort', 'supersede', 'workspace', 'move', 'changed', 'closed'] as const)('retains a pending old occurrence after %s without committing the replacement', async (change) => {
    const { runtime, face } = fixture()
    const decision = deferred<boolean>()
    const closed = vi.fn()
    const onClose = vi.fn(() => change === 'error' ? Promise.reject(new Error('close failed')) : decision.promise)
    await runtime.openInstance(a, { id: 'old', viewId: 'editor', title: 'Old', onClose, onClosed: closed, restoreDescriptor: { draft: 'saved' } })
    await runtime.openInstance(a, { id: 'other', viewId: 'editor', title: 'Other' })
    const originalGroup = runtime.getInstanceGroup(a, 'old')
    const abort = new AbortController()
    const navigation = runtime.beginNavigation(a, { sourceInstanceId: 'old', signal: abort.signal })
    const pending = runtime.openInstance(a, { id: 'new', viewId: 'editor', title: 'New' }, { replaceInstanceId: 'old', navigation })
    const rejected = expect(pending).rejects.toMatchObject(change === 'error' ? { message: 'close failed' } : { code: change === 'veto' ? 'close-vetoed' : 'superseded' })
    if (change === 'abort') abort.abort()
    if (change === 'supersede') await runtime.openInstance(a, { id: 'later', viewId: 'editor', title: 'Later' })
    if (change === 'workspace') runtime.selectWorkspace(b)
    if (change === 'move') face().moveInstance('old', { groupId: originalGroup, direction: 'right' })
    if (change === 'changed') runtime.updateInstance(a, 'old', { title: 'Edited', restoreDescriptor: { draft: 'edited' } })
    let closing: Promise<void> | undefined
    if (change === 'closed') closing = runtime.closeInstance(a, 'old')
    decision.resolve(change !== 'veto')
    await rejected
    await closing
    expect(onClose).toHaveBeenCalledOnce()
    expect(runtime.instances.getSnapshot().some(row => row.id === 'new')).toBe(false)
    if (change !== 'closed') {
      expect(runtime.instances.getSnapshot().find(row => row.id === 'old')?.descriptor).toEqual({ draft: change === 'changed' ? 'edited' : 'saved' })
      expect(closed).not.toHaveBeenCalled()
    } else expect(closed).toHaveBeenCalledOnce()
  })

  it('deduplicates an existing destination, removes old atomically and never closes the same id', async () => {
    const { runtime } = fixture()
    const closed = vi.fn()
    const destinationClose = vi.fn(() => false)
    await runtime.openInstance(a, { id: 'old', viewId: 'editor', title: 'Old', onClosed: closed })
    await runtime.openInstance(a, { id: 'existing', viewId: 'editor', title: 'Existing', onClose: destinationClose })
    const seen = vi.fn()
    runtime.instances.subscribe(seen)
    await runtime.openInstance(a, { id: 'existing', viewId: 'editor', title: 'Updated', restoreDescriptor: { line: 3 } }, { replaceInstanceId: 'old' })
    expect(seen).toHaveBeenCalledOnce()
    expect(runtime.instances.getSnapshot()).toHaveLength(1)
    expect(runtime.instances.getSnapshot()[0]).toMatchObject({ id: 'existing', active: true, descriptor: { line: 3 } })
    expect(closed).toHaveBeenCalledOnce()
    await runtime.openInstance(a, { id: 'existing', viewId: 'editor', title: 'Again' }, { replaceInstanceId: 'existing' })
    expect(destinationClose).not.toHaveBeenCalled()
    expect(closed).toHaveBeenCalledOnce()
  })

  it('honors an explicit different group and collapses the emptied origin in the same publication', async () => {
    const { runtime } = fixture()
    await runtime.openInstance(a, { id: 'old', viewId: 'editor', title: 'Old' })
    const destination = await runtime.openInstance(a, { id: 'other', viewId: 'editor', title: 'Other' }, { target: { fromInstanceId: 'old', direction: 'right' } })
    const seen = vi.fn()
    runtime.instances.subscribe(seen)
    await expect(runtime.openInstance(a, { id: 'new', viewId: 'editor', title: 'New' }, { replaceInstanceId: 'old', target: { groupId: destination } })).resolves.toBe(destination)
    expect(runtime.instances.getSnapshot().map(row => row.id)).toEqual(['other', 'new'])
    expect(seen).toHaveBeenCalledOnce()
    expect(runtime.getActiveGroup(a)).toBe(destination)
  })

  it('creates an explicit directional destination before removing its source without a transient empty tree', async () => {
    const { runtime } = fixture()
    const closed = vi.fn()
    await runtime.openInstance(a, { id: 'old', viewId: 'editor', title: 'Old', onClosed: closed })
    const origin = runtime.getInstanceGroup(a, 'old')
    const seen: string[][] = []
    runtime.instances.subscribe(() => seen.push(runtime.instances.getSnapshot().map(row => row.id)))
    const destination = await runtime.openInstance(a, { id: 'new', viewId: 'editor', title: 'New' }, { replaceInstanceId: 'old', target: { fromInstanceId: 'old', direction: 'right' } })
    expect(destination).not.toBe(origin)
    expect(seen).toEqual([['new']])
    expect(closed).toHaveBeenCalledOnce()
  })

  it('coalesces old close decisions and commits only the latest replacement', async () => {
    const { runtime } = fixture()
    const decision = deferred<boolean>()
    const onClose = vi.fn(() => decision.promise)
    const onClosed = vi.fn()
    await runtime.openInstance(a, { id: 'old', viewId: 'editor', title: 'Old', onClose, onClosed })
    const first = runtime.openInstance(a, { id: 'first', viewId: 'editor', title: 'First' }, { replaceInstanceId: 'old' })
    const rejected = expect(first).rejects.toMatchObject({ code: 'superseded' })
    const second = runtime.openInstance(a, { id: 'second', viewId: 'editor', title: 'Second' }, { replaceInstanceId: 'old' })
    decision.resolve(true)
    await rejected
    await second
    expect(onClose).toHaveBeenCalledOnce()
    expect(onClosed).toHaveBeenCalledOnce()
    expect(runtime.instances.getSnapshot().map(row => row.id)).toEqual(['second'])
  })

  it('cancels a cross-group replacement when old is explicitly closed while sharing its decision', async () => {
    const { runtime } = fixture()
    const decision = deferred<boolean>()
    const onClose = vi.fn(() => decision.promise)
    const onClosed = vi.fn()
    await runtime.openInstance(a, { id: 'old', viewId: 'editor', title: 'Old', onClose, onClosed })
    const groupId = await runtime.openInstance(a, { id: 'other', viewId: 'editor', title: 'Other' }, { target: { fromInstanceId: 'old', direction: 'right' } })
    const target = { groupId }
    const navigation = runtime.beginNavigation(a, { sourceInstanceId: 'old', target })
    const pending = runtime.openInstance(a, { id: 'new', viewId: 'editor', title: 'New' }, { replaceInstanceId: 'old', target, navigation })
    const rejected = expect(pending).rejects.toMatchObject({ code: 'superseded' })
    const close = runtime.closeInstance(a, 'old')
    decision.resolve(true)
    await rejected
    await close
    expect(onClose).toHaveBeenCalledOnce()
    expect(onClosed).toHaveBeenCalledOnce()
    expect(runtime.instances.getSnapshot().map(row => row.id)).toEqual(['other'])
  })

  it('retains both old and preview when the destination preview vetoes after old accepts', async () => {
    const { runtime } = fixture()
    const closed = vi.fn()
    await runtime.openInstance(a, { id: 'old', viewId: 'editor', title: 'Old', onClosed: closed })
    await runtime.openInstance(a, { id: 'preview', viewId: 'editor', title: 'Preview', onClose: () => false }, { preview: true })
    const seen = vi.fn()
    runtime.instances.subscribe(seen)
    await expect(runtime.openInstance(a, { id: 'new', viewId: 'editor', title: 'New' }, { replaceInstanceId: 'old', preview: true })).rejects.toMatchObject({ code: 'preview-vetoed' })
    expect(runtime.instances.getSnapshot().map(row => row.id)).toEqual(['old', 'preview'])
    expect(seen).not.toHaveBeenCalled()
    expect(closed).not.toHaveBeenCalled()
  })
})
