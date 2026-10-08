/** Public registry readiness, exact child ancestry and revision cancellation. */
import { describe, expect, it } from 'vitest'
import type { ISessions, SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { IWorkspaces, WorkspaceSnapshot, WorkspaceId, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { WorkspaceSidebarGrouping } from '../packages/dsh-right-sidebar/src/client/grouping.ts'

const root = 'root' as SessionId
const child = 'child' as SessionId
const a = 'workspace-a' as WorkspaceId
const b = 'workspace-b' as WorkspaceId

function summary(id: SessionId, parentId?: SessionId): SessionSummary {
  return { id, parentId, displayTitle: id, blank: false, running: false, updatedAt: 0, retainedBy: {} }
}
function workspace(workspaceId: WorkspaceId, sessionIds: readonly SessionId[]): WorkspaceView {
  return { workspaceId, sessionIds, path: '/same-path', title: 'Workspace', createdAt: '', updatedAt: '' }
}
function fixture() {
  const workspaces = createSnapshotStore<WorkspaceSnapshot>({ items: [], archivedSessionIds: [], pinnedSessionIds: [], phase: 'pending', state: 'loading', error: null })
  const sessions = createSnapshotStore<SessionListState>({ ids: [], byId: {}, phase: 'pending', projectionsBySession: {} })
  const owner = new WorkspaceSidebarGrouping({ list: workspaces } satisfies Pick<IWorkspaces, 'list'>, { list: sessions } satisfies Pick<ISessions, 'list'>)
  const signal = new AbortController().signal
  const readySessions = (rows = [summary(root), summary(child, root)]): void => {
    sessions.set({ ids: rows.map(row => row.id), byId: Object.fromEntries(rows.map(row => [row.id, row])), phase: 'ready', projectionsBySession: {} })
  }
  const readyWorkspaces = (items = [workspace(a, [root])]): void => { workspaces.set({ ...workspaces.getSnapshot(), items, phase: 'ready', state: 'idle', error: null }) }
  return { owner, workspaces, sessions, signal, readySessions, readyWorkspaces }
}

describe('native workspace grouping provider', () => {
  it('waits for baselines instead of selecting a temporary Session group', async () => {
    const f = fixture()
    const pending = f.owner.resolve(child, { signal: f.signal })
    let settled = false
    void pending.then(() => { settled = true })
    f.readySessions()
    await Promise.resolve()
    expect(settled).toBe(false)
    f.readyWorkspaces()
    await expect(pending).resolves.toEqual({ status: 'workspace', workspaceId: a })
    f.owner.dispose()
  })

  it('uses the nearest registered ancestor without changing the requested child source', async () => {
    const f = fixture()
    f.readySessions()
    f.readyWorkspaces([workspace(a, [root]), workspace(b, [child])])
    await expect(f.owner.resolve(child, { signal: f.signal })).resolves.toEqual({ status: 'workspace', workspaceId: b })
    f.readyWorkspaces([workspace(a, [root])])
    await expect(f.owner.resolve(child, { signal: f.signal })).resolves.toEqual({ status: 'workspace', workspaceId: a })
    expect(f.sessions.getSnapshot().byId[child].parentId).toBe(root)
    f.owner.dispose()
  })

  it('waits for the Session baseline even when workspace membership names the source', async () => {
    const f = fixture()
    f.readyWorkspaces([workspace(a, [child])])
    const pending = f.owner.resolve(child, { signal: f.signal })
    let settled = false
    void pending.then(() => { settled = true })
    await Promise.resolve()
    expect(settled).toBe(false)
    f.readySessions()
    await expect(pending).resolves.toEqual({ status: 'workspace', workspaceId: a })
    f.readySessions([summary(root)])
    await expect(f.owner.resolve(child, { signal: f.signal })).rejects.toMatchObject({ code: 'unknown-source' })
    f.owner.dispose()
  })

  it('rejects a pending membership resolution when the ready Session catalog lacks its source', async () => {
    const f = fixture()
    f.readyWorkspaces([workspace(a, [child])])
    const pending = f.owner.resolve(child, { signal: f.signal })
    const rejection = expect(pending).rejects.toMatchObject({ code: 'unknown-source' })
    f.readySessions([summary(root)])
    await rejection
    f.owner.dispose()
  })

  it('returns none only for a known root without membership, never matching cwd or paths', async () => {
    const f = fixture()
    f.readySessions([{ ...summary(root), cwd: '/same-path' }])
    f.readyWorkspaces([workspace(a, [])])
    await expect(f.owner.resolve(root, { signal: f.signal })).resolves.toEqual({ status: 'none' })
    f.owner.dispose()
  })

  it.each(['unknown-source', 'unknown-ancestor', 'ancestry-cycle', 'ambiguous-membership'] as const)('rejects %s without selecting a fallback layout', async code => {
    const f = fixture()
    f.readySessions(code === 'unknown-source' ? [summary(root)] : code === 'unknown-ancestor' ? [summary(child, root)] : code === 'ancestry-cycle' ? [summary(child, root), summary(root, child)] : undefined)
    f.readyWorkspaces(code === 'ambiguous-membership' ? [workspace(a, [child]), workspace(b, [child])] : [])
    await expect(f.owner.resolve(child, { signal: f.signal })).rejects.toMatchObject({ code })
    f.owner.dispose()
  })

  it('publishes membership/readiness/ancestry changes but ignores presentation and list order', () => {
    const f = fixture()
    f.readySessions()
    f.readyWorkspaces()
    const initial = f.owner.revision.getSnapshot()
    const snapshot = f.sessions.getSnapshot()
    f.sessions.set({ ...snapshot, byId: { ...snapshot.byId, [root]: { ...snapshot.byId[root], displayTitle: 'Renamed', cwd: '/changed' } } })
    f.readyWorkspaces([workspace(a, [root])])
    expect(f.owner.revision.getSnapshot()).toBe(initial)
    f.readyWorkspaces([workspace(b, [root])])
    expect(f.owner.revision.getSnapshot()).toBe(initial + 1)
    f.readySessions([summary(root), summary(child)])
    expect(f.owner.revision.getSnapshot()).toBe(initial + 2)
    f.owner.dispose()
  })

  it('propagates registry failure and later recovers from a new revision', async () => {
    const f = fixture()
    f.readySessions()
    const error = { code: 'workspace/not-found', message: 'Registry unavailable', details: { workspaceId: a } }
    f.workspaces.set({ ...f.workspaces.getSnapshot(), state: 'error', error })
    await expect(f.owner.resolve(child, { signal: f.signal })).rejects.toMatchObject({ code: 'registry-unavailable', cause: error })
    f.readyWorkspaces()
    await expect(f.owner.resolve(child, { signal: f.signal })).resolves.toEqual({ status: 'workspace', workspaceId: a })
    f.owner.dispose()
  })

  it('cancels pending caller waits and teardown without inventing a resolved group', async () => {
    const f = fixture()
    const controller = new AbortController()
    const reason = new Error('Selection replaced')
    const aborted = f.owner.resolve(child, { signal: controller.signal })
    const check = expect(aborted).rejects.toBe(reason)
    controller.abort(reason)
    await check
    const pending = f.owner.resolve(child, { signal: f.signal })
    const disposed = expect(pending).rejects.toMatchObject({ code: 'disposed' })
    f.owner.dispose()
    await disposed
    await expect(f.owner.resolve(child, { signal: f.signal })).rejects.toMatchObject({ code: 'disposed' })
  })
})
