/** Workspace registry grouping without owning sidebar layouts or Session references. */
import type { ISessions, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { IWorkspaces } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SidebarRightGrouping } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

type Resolution = Awaited<ReturnType<SidebarRightGrouping['resolve']>>

/** Reasons a source cannot be assigned to a layout group from public registry evidence. */
export type WorkspaceGroupingErrorCode = 'registry-unavailable' | 'unknown-source' | 'unknown-ancestor' | 'ancestry-cycle' | 'ambiguous-membership' | 'disposed'

/** Explicit grouping failure; no failure selects an alternate layout group. */
export class WorkspaceGroupingError extends Error {
  /** @param code - failure category. @param message - diagnostic. @param cause - original registry failure, when present. */
  constructor(readonly code: WorkspaceGroupingErrorCode, message: string, cause?: unknown) {
    super(message, { cause })
    this.name = 'WorkspaceGroupingError'
  }
}

/** Resolves stable Workspace identities and retains the requested Session as the content source. */
export class WorkspaceSidebarGrouping implements SidebarRightGrouping {
  private readonly revisionStore = createSnapshotStore(0)
  readonly revision: SidebarRightGrouping['revision'] = this.revisionStore
  private evidence: string
  private disposed = false
  private readonly lifetime = new AbortController()
  private readonly unsubscribe: readonly (() => void)[]

  /** @param workspaces - Host-authoritative registry. @param sessions - public catalog and parent ancestry. */
  constructor(private readonly workspaces: Pick<IWorkspaces, 'list'>, private readonly sessions: Pick<ISessions, 'list'>) {
    this.evidence = this.readEvidence()
    this.unsubscribe = [workspaces.list.subscribe(this.changed), sessions.list.subscribe(this.changed)]
  }

  /**
   * Resolve the current registry evidence, waiting for an initial baseline when needed.
   * @param sourceSessionId - exact originating Session, including children.
   * @param options - caller cancellation; selection revisions are owned by the native caller.
   * @returns stable workspace identity or confirmed absence; rejects on unavailable or invalid evidence.
   */
  resolve(sourceSessionId: SessionId, options: Parameters<SidebarRightGrouping['resolve']>[1]): ReturnType<SidebarRightGrouping['resolve']> {
    if (this.disposed) return Promise.reject(new WorkspaceGroupingError('disposed', 'Sidebar grouping provider is disposed'))
    const signal = AbortSignal.any([options.signal, this.lifetime.signal])
    return new Promise<Resolution>((resolve, reject) => {
      let settled = false
      let unsubscribe: (() => void) | undefined
      const finish = (operation: () => void): void => {
        if (settled) return
        settled = true
        unsubscribe?.()
        signal.removeEventListener('abort', abort)
        operation()
      }
      const abort = (): void => { finish(() => { reject(signal.reason) }) }
      const check = (): void => {
        if (signal.aborted) { abort(); return }
        try {
          const resolution = this.evaluate(sourceSessionId)
          if (resolution !== undefined) finish(() => { resolve(resolution) })
        } catch (error) { finish(() => { reject(error) }) }
      }
      unsubscribe = this.revision.subscribe(check)
      signal.addEventListener('abort', abort, { once: true })
      check()
    })
  }

  /** Cancel pending resolutions and release both registry subscriptions, without touching saved data. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const unsubscribe of this.unsubscribe) unsubscribe()
    this.lifetime.abort(new WorkspaceGroupingError('disposed', 'Sidebar grouping provider is disposed'))
  }

  private readonly changed = (): void => {
    if (this.disposed) return
    const evidence = this.readEvidence()
    if (evidence === this.evidence) return
    this.evidence = evidence
    this.revisionStore.set(this.revisionStore.getSnapshot() + 1)
  }

  private readEvidence(): string {
    const workspace = this.workspaces.list.getSnapshot()
    const session = this.sessions.list.getSnapshot()
    return JSON.stringify({
      workspacePhase: workspace.phase,
      workspaceFailure: workspace.state === 'error' ? workspace.error : null,
      memberships: workspace.items.map(item => [item.workspaceId, [...item.sessionIds].sort()]).sort(([a], [b]) => String(a).localeCompare(String(b))),
      sessionPhase: session.phase,
      ancestry: Object.values(session.byId).map(item => [item.id, item.parentId ?? null]).sort(([a], [b]) => String(a).localeCompare(String(b))),
    })
  }

  private evaluate(sourceSessionId: SessionId): Resolution | undefined {
    const workspace = this.workspaces.list.getSnapshot()
    const session = this.sessions.list.getSnapshot()
    if (workspace.state === 'error') throw new WorkspaceGroupingError('registry-unavailable', 'Workspace registry is unavailable', workspace.error)
    if (workspace.phase !== 'ready') return undefined
    const visited = new Set<SessionId>()
    let current: SessionId | undefined = sourceSessionId
    while (current !== undefined) {
      if (visited.has(current)) throw new WorkspaceGroupingError('ancestry-cycle', `Session ancestry cycle at ${current}`)
      visited.add(current)
      const row: SessionSummary | undefined = session.byId[current]
      if (session.phase === 'ready' && row === undefined) {
        throw new WorkspaceGroupingError(current === sourceSessionId ? 'unknown-source' : 'unknown-ancestor', `Session ${current} is absent from the ready catalog`)
      }
      const ancestor = current
      const memberships = workspace.items.filter(item => item.sessionIds.includes(ancestor))
      if (memberships.length > 1) throw new WorkspaceGroupingError('ambiguous-membership', `Session ${current} belongs to multiple Workspace rows`)
      if (memberships.length === 1) return { status: 'workspace', workspaceId: memberships[0]!.workspaceId }
      if (row === undefined) {
        return undefined
      }
      current = row.parentId
    }
    if (session.phase !== 'ready') return undefined
    return { status: 'none' }
  }
}
