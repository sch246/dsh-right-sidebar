/** Sole runtime owner of launcher registrations and per-workspace grouped layouts. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { WorkspaceWorkbenchView } from './WorkspaceWorkbench'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  PanelInjected,
  RightSidebarGroup,
  RightSidebarGroupNavigation,
  RightSidebarNavigationCommit,
  RightSidebarNavigation,
  RightSidebarNavigationOptions,
  RightSidebarInstance,
  RightSidebarInstanceMembership,
  RightSidebarInstanceInput,
  RightSidebarInstanceUpdate,
  RightSidebarInstanceViewUpdate,
  RightSidebarLauncher,
  RightSidebarLauncherEntry,
  RightSidebarLayoutNode,
  RightSidebarMoveTarget,
  RightSidebarOpenOptions,
  RightSidebarRestorer,
  RightSidebarService,
  RightSidebarSessionId,
  RightSidebarWorkspaceId,
  RightSidebarTabOrientation,
  RightSidebarTarget,
  RightSidebarWorkbench,
} from './contract'
import { RightSidebarError } from './contract'
import {
  collapseGroup,
  findGroup,
  groupContaining,
  groupsOf,
  mapGroup,
  mapSplit,
  resolveDirectionalGroup,
  splitGroup,
} from './layout'

interface RuntimeInstance extends RightSidebarInstance {
  readonly restoreDescriptor?: unknown
  readonly onClose?: () => boolean | Promise<boolean>
  readonly onClosed?: () => void
  readonly onNavigate?: (descriptor: unknown, navigation: RightSidebarNavigation) => boolean | Promise<boolean>
}

interface WorkspaceRecord {
  snapshot: RightSidebarWorkbench
  readonly listeners: Set<() => void>
  readonly source: HostObservable<RightSidebarWorkbench>
}

interface LauncherRegistration extends RightSidebarLauncherEntry {
  readonly open: RightSidebarLauncher['open']
}

interface PanelBinding {
  readonly workspaceId: RightSidebarWorkspaceId
}

interface NavigationEntry {
  readonly id: string
  readonly descriptor: unknown
}

interface GroupHistory {
  entries: NavigationEntry[]
  cursor: number
  busy: boolean
}

interface ClosingOperation {
  readonly instance: RuntimeInstance
  readonly promise: Promise<boolean>
}

interface PreparedOpen {
  readonly root: RightSidebarLayoutNode
  readonly removed: readonly { group: RightSidebarGroup; instance: RuntimeInstance }[]
}

interface PersistedInstance {
  readonly id: string
  readonly sourceSessionId?: RightSidebarSessionId
  readonly viewId: string
  readonly title: string
  readonly preview: boolean
  readonly restoreDescriptor?: unknown
}

interface PersistedGroup {
  readonly kind: 'group'
  readonly id: string
  readonly tabOrientation: RightSidebarTabOrientation
  readonly verticalRailWidth: number
  readonly instances: readonly PersistedInstance[]
  readonly activeInstanceId?: string
}

interface PersistedSplit {
  readonly kind: 'split'
  readonly id: string
  readonly axis: 'horizontal' | 'vertical'
  readonly ratio: number
  readonly first: PersistedNode
  readonly second: PersistedNode
}

type PersistedNode = PersistedGroup | PersistedSplit

interface PersistedWorkbench {
  readonly root: PersistedNode
  readonly activeGroupId: string
  readonly defaultTabOrientation: RightSidebarTabOrientation
}

interface PersistedPayload {
  readonly version: 2
  readonly workspaces: Readonly<Record<string, PersistedWorkbench>>
}

const LEGACY_STORAGE_KEY = '@dsh-external/dsh-right-sidebar/workbench/1'
const STORAGE_KEY = '@dsh-external/dsh-right-sidebar/workbench/workspace/2'
const INVALID_STORAGE_KEY = `${STORAGE_KEY}-invalid-backup`
const DEFAULT_RAIL_WIDTH = 180

/** Internal implementation behind the frozen public Context service. */
export class RightSidebarRuntime implements RightSidebarService {
  readonly #ctx: Context
  readonly #workspaces = new Map<RightSidebarWorkspaceId, WorkspaceRecord>()
  readonly #instanceListeners = new Set<() => void>()
  #instanceMembership: readonly RightSidebarInstanceMembership[] = []
  readonly instances: HostObservable<readonly RightSidebarInstanceMembership[]> = {
    getSnapshot: () => this.#instanceMembership,
    subscribe: listener => { this.#instanceListeners.add(listener); return () => { this.#instanceListeners.delete(listener) } },
  }
  readonly #viewListeners = new Set<() => void>()
  #views: readonly WorkspaceWorkbenchView[] = []
  readonly workbenchViews: HostObservable<readonly WorkspaceWorkbenchView[]> = {
    getSnapshot: () => this.#views,
    subscribe: listener => { this.#viewListeners.add(listener); return () => { this.#viewListeners.delete(listener) } },
  }
  readonly currentWorkspace: HostObservable<RightSidebarWorkspaceId | undefined> = {
    getSnapshot: () => this.#binding?.workspaceId,
    subscribe: listener => { this.#viewListeners.add(listener); return () => { this.#viewListeners.delete(listener) } },
  }
  readonly #launcherListeners = new Set<() => void>()
  readonly #closing = new Map<RightSidebarWorkspaceId, Map<string, ClosingOperation>>()
  readonly #restorers = new Map<string, RightSidebarRestorer>()
  readonly #openGenerations = new Map<string, number>()
  readonly #history = new Map<string, GroupHistory>()
  readonly #navigations = new Map<string, AbortController>()
  readonly #requests = new WeakMap<object, RightSidebarNavigation>()
  readonly #preparedCommits = new WeakMap<RightSidebarNavigation, (id: string, destination: RightSidebarNavigationCommit, prepared: PreparedOpen) => boolean>()
  readonly #navigationOrder = new WeakMap<AbortController, number>()
  #nextNavigation = 0
  #focusEpoch = 0
  #focusRequest: { readonly workspaceId: RightSidebarWorkspaceId; readonly groupId: string; readonly epoch: number; readonly hold: boolean } | undefined
  readonly #offViewChanges: () => void
  readonly #persisted: Record<string, PersistedWorkbench>
  #launchers: readonly LauncherRegistration[] = Object.freeze([])
  #binding: PanelBinding | undefined
  #disposed = false
  #nextIdentity = 1

  readonly #launcherSource: HostObservable<readonly RightSidebarLauncherEntry[]> = {
    getSnapshot: () => this.#launchers,
    subscribe: listener => {
      this.#launcherListeners.add(listener)
      return () => { this.#launcherListeners.delete(listener) }
    },
  }

  /** @param ctx - Client context supplying the live view ledger and Host layout service. */
  constructor(ctx: Context) {
    this.#ctx = ctx
    this.#persisted = readPersisted()
    this.#offViewChanges = ctx.on('slots/changed', (key) => {
      if (key === 'rightbar.view') this.#reconcileViews()
    })
  }

  /** Select the Host registry workspace without rebinding on same-workspace Session switches. */
  selectWorkspace(workspaceId: RightSidebarWorkspaceId | undefined): void {
    this.#assertAlive()
    this.#ctx.layout.selectDetailsWorkspace(workspaceId)
    if (this.#binding?.workspaceId === workspaceId) return
    for (const controller of this.#navigations.values()) controller.abort(new Error('workspace replaced'))
    this.#navigations.clear()
    this.#focusRequest = undefined
    this.#binding = undefined
    if (workspaceId !== undefined) {
      const face = this.createPanelFace(workspaceId)
      this.#views = [...this.#views.filter(view => view.workspaceId !== workspaceId), { workspaceId, face }]
    }
    this.#notify(this.#viewListeners)
  }

  /** @inheritdoc */
  listLegacyLayouts(workspaceId: RightSidebarWorkspaceId): readonly RightSidebarSessionId[] {
    this.#assertAlive()
    const members = this.#ctx.workspaces.list.getSnapshot().items.find(item => item.workspaceId === workspaceId)?.sessionIds ?? []
    const legacy = readLegacyPersisted()
    return members.filter(id => legacy[id] !== undefined)
  }

  /** @inheritdoc */
  importLegacyLayout(workspaceId: RightSidebarWorkspaceId, sessionId: RightSidebarSessionId): void {
    this.#assertMounted(workspaceId)
    if (!this.listLegacyLayouts(workspaceId).includes(sessionId)) throw new Error('right-sidebar: selected legacy layout does not belong to this workspace')
    const session = this.#workspace(workspaceId)
    if (groupsOf(session.snapshot.root).some(group => group.instances.length > 0)) throw new Error('right-sidebar: import requires an empty workspace; saved layouts are never merged')
    const selected = readLegacyPersisted()[sessionId]
    if (selected === undefined) throw new Error('right-sidebar: selected legacy layout is unavailable')
    const snapshot = hydrateWorkbench(selected, sessionId)
    this.#reserveIdentities(snapshot.root)
    this.#write(session, snapshot)
    for (const viewId of this.#restorers.keys()) void this.#restoreView(viewId)
  }

  /** @inheritdoc */
  registerLauncher(launcher: RightSidebarLauncher): () => void {
    this.#assertAlive()
    if (this.#launchers.some(current => current.id === launcher.id)) {
      throw new RightSidebarError('duplicate-launcher', `right-sidebar: launcher "${launcher.id}" is already registered`)
    }
    const registration: LauncherRegistration = Object.freeze({ ...launcher })
    this.#launchers = Object.freeze([...this.#launchers, registration])
    this.#notify(this.#launcherListeners)
    let active = true
    return () => {
      if (!active) return
      active = false
      if (!this.#launchers.includes(registration)) return
      this.#launchers = Object.freeze(this.#launchers.filter(row => row !== registration))
      this.#notify(this.#launcherListeners)
    }
  }

  /** @inheritdoc */
  registerRestorer(viewId: string, restore: RightSidebarRestorer): () => void {
    this.#assertAlive()
    if (this.#restorers.has(viewId)) {
      throw new RightSidebarError('duplicate-restorer', `right-sidebar: restorer "${viewId}" is already registered`)
    }
    this.#restorers.set(viewId, restore)
    void this.#restoreView(viewId)
    let active = true
    return () => {
      if (!active) return
      active = false
      if (this.#restorers.get(viewId) !== restore) return
      this.#restorers.delete(viewId)
      this.#markViewMissing(viewId)
    }
  }

  /** @inheritdoc */
  async launch(workspaceId: RightSidebarWorkspaceId, launcherId: string, selection?: unknown): Promise<void> {
    this.#assertMounted(workspaceId)
    const launcher = this.#launchers.find(current => current.id === launcherId)
    if (launcher === undefined) {
      throw new RightSidebarError('unknown-launcher', `right-sidebar: launcher "${launcherId}" is not registered`)
    }
    await launcher.open(workspaceId, selection)
  }

  /** @inheritdoc */
  async openInstance(
    workspaceId: RightSidebarWorkspaceId,
    input: RightSidebarInstanceInput,
    options: RightSidebarOpenOptions = {},
  ): Promise<string> {
    this.#assertMounted(workspaceId)
    this.#assertView(input.viewId)
    const restoreDescriptor = cloneDescriptor(input.restoreDescriptor)
    const session = this.#workspace(workspaceId)
    const existingGroup = groupContaining(session.snapshot.root, input.id)
    const replacedGroup = options.replaceInstanceId === undefined ? undefined : groupContaining(session.snapshot.root, options.replaceInstanceId)
    if (options.replaceInstanceId !== undefined && replacedGroup === undefined) this.#throwUnknownInstance(workspaceId, options.replaceInstanceId)
    const target = options.target ?? (replacedGroup === undefined ? undefined : { groupId: replacedGroup.id })
    const navigation = options.navigation ?? this.beginNavigation(workspaceId, {
      ...(target === undefined ? {} : { target }),
    })
    const assertCurrent = (): void => {
      if (!navigation.current()) throw new RightSidebarError('superseded', 'right-sidebar: navigation was cancelled')
    }
    assertCurrent()
    if (replacedGroup !== undefined && options.replaceInstanceId !== input.id) {
      return this.#openReplacing(workspaceId, input, { ...options, target }, restoreDescriptor, navigation, replacedGroup)
    }
    if (existingGroup !== undefined) {
      this.#advanceOpenGeneration(`${String(workspaceId)}\u0000group:${existingGroup.id}`)
      if (!navigation.commit(input.id, {
        descriptor: restoreDescriptor,
        title: input.title,
        pin: options.preview !== true,
      })) throw new RightSidebarError('superseded', 'right-sidebar: navigation was cancelled')
      return existingGroup.id
    }

    let targetGroup = this.#resolveOpenGroup(session, options.target)
    const operationKey = `${String(workspaceId)}\u0000${targetGroup === undefined
      ? targetKey(options.target, session.snapshot.activeGroupId)
      : `group:${targetGroup.id}`}`
    const generation = this.#advanceOpenGeneration(operationKey)
    const priorPreview = options.preview === true
      ? targetGroup?.instances.find(instance => instance.preview) as RuntimeInstance | undefined
      : undefined
    if (priorPreview !== undefined) {
      const closed = await this.#requestClose(workspaceId, priorPreview)
      this.#assertOpenCurrent(operationKey, generation)
      assertCurrent()
      if (!closed) {
        throw new RightSidebarError('preview-vetoed', `right-sidebar: preview "${priorPreview.id}" vetoed replacement`)
      }
      const currentGroup = groupContaining(session.snapshot.root, priorPreview.id)
      if (currentGroup !== undefined && currentGroup.instances.includes(priorPreview)) {
        this.#removeInstance(session, currentGroup, priorPreview, false)
      }
      targetGroup = this.#resolveOpenGroup(session, options.target)
      if (targetGroup?.instances.some(instance => instance.preview) === true) {
        throw new RightSidebarError(
          'superseded',
          'right-sidebar: preview changed while its close decision was pending',
        )
      }
    }
    this.#assertOpenCurrent(operationKey, generation)
    assertCurrent()

    let groupId = targetGroup?.id
    let root = session.snapshot.root
    if (groupId === undefined) {
      const relative = options.target
      if (relative === undefined || 'groupId' in relative || relative.direction === 'center') {
        throw new RightSidebarError('unknown-group', 'right-sidebar: target group is unavailable')
      }
      const source = groupContaining(root, relative.fromInstanceId)
      if (source === undefined) this.#throwUnknownInstance(workspaceId, relative.fromInstanceId)
      const created = this.#newGroup(session.snapshot.defaultTabOrientation)
      groupId = created.id
      root = splitGroup(root, source.id, relative.direction, created, this.#newId('split'))
    }

    if (targetGroup?.activeInstanceId !== undefined
      && !this.#history.has(`${String(workspaceId)}\u0000${targetGroup.id}`)) this.recordNavigation(workspaceId, targetGroup.activeInstanceId)
    const opened: RuntimeInstance = Object.freeze({
      id: input.id,
      sourceSessionId: input.sourceSessionId,
      viewId: input.viewId,
      title: input.title,
      preview: options.preview === true,
      resourceMissing: input.resourceMissing === true,
      availability: 'ready',
      restoreDescriptor,
      onClose: input.onClose,
      onClosed: input.onClosed,
      onNavigate: input.onNavigate,
    })
    root = mapGroup(root, groupId, group => Object.freeze({
      ...group,
      instances: Object.freeze([...group.instances, opened]),
      activeInstanceId: opened.id,
    }))
    this.#write(session, { ...session.snapshot, root, activeGroupId: groupId })
    navigation.commit(input.id, { descriptor: restoreDescriptor, title: input.title })
    return groupId
  }

  async #openReplacing(
    workspaceId: RightSidebarWorkspaceId,
    input: RightSidebarInstanceInput,
    options: RightSidebarOpenOptions,
    restoreDescriptor: unknown,
    navigation: RightSidebarNavigation,
    oldGroup: RightSidebarGroup,
  ): Promise<string> {
    const session = this.#workspace(workspaceId)
    const old = oldGroup.instances.find(instance => instance.id === options.replaceInstanceId) as RuntimeInstance
    const commit = this.#preparedCommits.get(navigation)
    if (commit === undefined) throw new RightSidebarError('superseded', 'right-sidebar: navigation belongs to another provider')
    const existing = groupContaining(session.snapshot.root, input.id)
    const targetGroup = existing ?? this.#resolveOpenGroup(session, options.target)
    const operationKey = `${String(workspaceId)}\u0000${targetGroup === undefined
      ? targetKey(options.target, session.snapshot.activeGroupId) : `group:${targetGroup.id}`}`
    const generation = this.#advanceOpenGeneration(operationKey)
    const occurrenceKey = `${String(workspaceId)}\u0000instance:${old.id}`
    const occurrenceGeneration = this.#advanceOpenGeneration(occurrenceKey)
    const removed = [{ group: oldGroup, instance: old }]
    const preview = options.preview === true && existing === undefined
      ? targetGroup?.instances.find(instance => instance.preview && instance !== old) as RuntimeInstance | undefined : undefined
    if (preview !== undefined && targetGroup !== undefined) removed.push({ group: targetGroup, instance: preview })
    const assertCurrent = (): void => {
      this.#assertOpenCurrent(operationKey, generation)
      this.#assertOpenCurrent(occurrenceKey, occurrenceGeneration)
      if (!navigation.current() || removed.some(({ group, instance }) => {
        const current = groupContaining(session.snapshot.root, instance.id)
        return current?.id !== group.id || !current.instances.includes(instance)
      }) || (targetGroup !== undefined && findGroup(session.snapshot.root, targetGroup.id) === undefined)
        || (existing !== undefined && groupContaining(session.snapshot.root, input.id)?.id !== existing.id)) {
        throw new RightSidebarError('superseded', 'right-sidebar: replacement occurrence or destination changed')
      }
      this.#assertView(input.viewId)
    }
    for (const { instance } of removed) {
      const accepted = await this.#requestClose(workspaceId, instance)
      assertCurrent()
      if (!accepted) throw new RightSidebarError(instance === old ? 'close-vetoed' : 'preview-vetoed',
        `right-sidebar: instance "${instance.id}" vetoed replacement`)
    }
    assertCurrent()
    let root = session.snapshot.root
    let groupId = targetGroup?.id
    if (groupId === undefined) {
      const relative = options.target
      if (relative === undefined || 'groupId' in relative || relative.direction === 'center') {
        throw new RightSidebarError('unknown-group', 'right-sidebar: replacement target is unavailable')
      }
      const source = groupContaining(root, relative.fromInstanceId)
      if (source === undefined) this.#throwUnknownInstance(workspaceId, relative.fromInstanceId)
      const created = this.#newGroup(session.snapshot.defaultTabOrientation)
      groupId = created.id
      root = splitGroup(root, source.id, relative.direction, created, this.#newId('split'))
    }
    for (const { group, instance } of removed) {
      root = mapGroup(root, group.id, current => {
        const instances = current.instances.filter(item => item !== instance)
        const index = current.instances.indexOf(instance)
        return Object.freeze({ ...current, instances: Object.freeze(instances),
          activeInstanceId: current.activeInstanceId === instance.id
            ? instances[index]?.id ?? instances[index - 1]?.id : current.activeInstanceId })
      })
    }
    if (existing === undefined) {
      const opened: RuntimeInstance = Object.freeze({
        id: input.id, sourceSessionId: input.sourceSessionId, viewId: input.viewId, title: input.title,
        preview: options.preview === true, resourceMissing: input.resourceMissing === true,
        availability: 'ready', restoreDescriptor, onClose: input.onClose, onClosed: input.onClosed, onNavigate: input.onNavigate,
      })
      root = mapGroup(root, groupId, group => {
        const instances = [...group.instances]
        const index = group.id === oldGroup.id ? oldGroup.instances.indexOf(old) : instances.length
        instances.splice(Math.min(index, instances.length), 0, opened)
        return Object.freeze({ ...group, instances: Object.freeze(instances), activeInstanceId: input.id })
      })
    }
    for (const { group } of removed) {
      if (group.id !== groupId && findGroup(root, group.id)?.instances.length === 0 && groupsOf(root).length > 1) {
        root = collapseGroup(root, group.id)
      }
    }
    if (!commit(input.id, { descriptor: restoreDescriptor, title: input.title, pin: options.preview !== true }, { root, removed })) {
      throw new RightSidebarError('superseded', 'right-sidebar: replacement navigation was cancelled')
    }
    return groupId
  }

  /** @inheritdoc */
  getActiveGroup(workspaceId: RightSidebarWorkspaceId): string {
    this.#assertMounted(workspaceId)
    return this.#workspace(workspaceId).snapshot.activeGroupId
  }

  /** @inheritdoc */
  getInstanceGroup(workspaceId: RightSidebarWorkspaceId, id: string): string {
    this.#assertAlive()
    const session = this.#workspaces.get(workspaceId)
    const group = session === undefined ? undefined : groupContaining(session.snapshot.root, id)
    if (group === undefined) this.#throwUnknownInstance(workspaceId, id)
    return group.id
  }

  /** @inheritdoc */
  resolveTarget(workspaceId: RightSidebarWorkspaceId, target: RightSidebarTarget): string | undefined {
    this.#assertAlive()
    const session = this.#workspaces.get(workspaceId)
    if (session === undefined) this.#throwUnknownInstance(workspaceId, 'fromInstanceId' in target ? target.fromInstanceId : '')
    if ('groupId' in target) {
      if (findGroup(session.snapshot.root, target.groupId) === undefined) {
        throw new RightSidebarError('unknown-group', `right-sidebar: group "${target.groupId}" is unavailable`)
      }
      return target.groupId
    }
    const source = groupContaining(session.snapshot.root, target.fromInstanceId)
    if (source === undefined) this.#throwUnknownInstance(workspaceId, target.fromInstanceId)
    return resolveDirectionalGroup(session.snapshot.root, source.id, target.direction)
  }

  /** @inheritdoc */
  activateInstance(workspaceId: RightSidebarWorkspaceId, id: string): void {
    this.#assertMounted(workspaceId)
    const session = this.#knownWorkspace(workspaceId, id)
    const group = groupContaining(session.snapshot.root, id) as RightSidebarGroup
    this.#activate(session, group.id, id)
  }

  /** @inheritdoc */
  pinInstance(workspaceId: RightSidebarWorkspaceId, id: string): void {
    this.#assertAlive()
    const session = this.#knownWorkspace(workspaceId, id)
    this.#pin(session, groupContaining(session.snapshot.root, id) as RightSidebarGroup, id)
  }

  /** @inheritdoc */
  updateInstance(workspaceId: RightSidebarWorkspaceId, id: string, update: RightSidebarInstanceUpdate): void {
    this.#assertAlive()
    const session = this.#knownWorkspace(workspaceId, id)
    const group = groupContaining(session.snapshot.root, id) as RightSidebarGroup
    const current = group.instances.find(instance => instance.id === id) as RuntimeInstance
    const replacesDescriptor = Object.prototype.hasOwnProperty.call(update, 'restoreDescriptor')
    const restoreDescriptor = replacesDescriptor
      ? cloneDescriptor(update.restoreDescriptor)
      : current.restoreDescriptor
    const title = update.title ?? current.title
    const resourceMissing = update.resourceMissing ?? current.resourceMissing
    if (title === current.title && resourceMissing === current.resourceMissing && !replacesDescriptor) return
    this.#replaceInstance(session, group, current, Object.freeze({ ...current, title, resourceMissing, restoreDescriptor }))
  }

  /** @inheritdoc */
  switchInstanceView(
    workspaceId: RightSidebarWorkspaceId,
    id: string,
    update: RightSidebarInstanceViewUpdate,
  ): void {
    this.#assertAlive()
    this.#assertView(update.viewId)
    const descriptor = cloneDescriptor(update.restoreDescriptor)
    const session = this.#knownWorkspace(workspaceId, id)
    const group = groupContaining(session.snapshot.root, id) as RightSidebarGroup
    const current = group.instances.find(instance => instance.id === id) as RuntimeInstance
    this.#replaceInstance(session, group, current, Object.freeze({
      ...current,
      viewId: update.viewId,
      title: update.title ?? current.title,
      restoreDescriptor: descriptor,
      onClose: update.onClose,
      onClosed: update.onClosed,
      onNavigate: update.onNavigate,
      availability: 'ready',
    }))
  }

  /** @inheritdoc */
  async closeInstance(workspaceId: RightSidebarWorkspaceId, id: string): Promise<void> {
    this.#assertAlive()
    const session = this.#knownWorkspace(workspaceId, id)
    const group = groupContaining(session.snapshot.root, id) as RightSidebarGroup
    const instance = group.instances.find(current => current.id === id) as RuntimeInstance
    this.#cancelNavigation(session, group.id)
    this.#advanceOpenGeneration(`${String(workspaceId)}\u0000instance:${id}`)
    if (!await this.#requestClose(workspaceId, instance)) return
    const currentGroup = groupContaining(session.snapshot.root, id)
    if (currentGroup === undefined || !currentGroup.instances.includes(instance)) return
    this.#removeInstance(session, currentGroup, instance, true)
  }

  /** Record a committed feature navigation checkpoint for an instance. */
  recordNavigation(workspaceId: RightSidebarWorkspaceId, id: string): void {
    const session = this.#knownWorkspace(workspaceId, id)
    const group = groupContaining(session.snapshot.root, id) as RightSidebarGroup
    const instance = group.instances.find(value => value.id === id) as RuntimeInstance
    this.#recordNavigation(session, group, id, instance.restoreDescriptor)
  }

  /** Start once per request object so waterfall delegation cannot revive a stale request. */
  beginNavigation(workspaceId: RightSidebarWorkspaceId, options: RightSidebarNavigationOptions = {}): RightSidebarNavigation {
    if (options.request !== undefined) {
      const existing = this.#requests.get(options.request)
      if (existing !== undefined) return existing
    }
    this.#assertMounted(workspaceId)
    const session = this.#workspace(workspaceId)
    const origin = options.sourceInstanceId === undefined ? undefined : groupContaining(session.snapshot.root, options.sourceInstanceId)
    if (options.sourceInstanceId !== undefined && origin === undefined) this.#throwUnknownInstance(workspaceId, options.sourceInstanceId)
    const groupId = this.#resolveOpenGroup(session, options.target)?.id ?? origin?.id ?? session.snapshot.activeGroupId
    const navigation = this.#beginNavigation(workspaceId, groupId, options)
    if (options.request !== undefined) this.#requests.set(options.request, navigation)
    return navigation
  }

  #beginNavigation(
    workspaceId: RightSidebarWorkspaceId,
    groupId: string,
    options: RightSidebarNavigationOptions,
    replay?: { history: GroupHistory; index: number; id: string },
  ): RightSidebarNavigation {
    const session = this.#workspace(workspaceId)
    const binding = this.#binding
    const key = `${String(workspaceId)}\u0000${groupId}`
    const group = findGroup(session.snapshot.root, groupId)
    const active = group?.instances.find(instance => instance.id === group.activeInstanceId) as RuntimeInstance | undefined
    if (group !== undefined && active?.availability === 'ready' && !this.#history.has(key)) {
      this.#recordNavigation(session, group, active.id, active.restoreDescriptor)
    }
    this.#navigations.get(key)?.abort(new Error('navigation superseded'))
    const controller = new AbortController()
    this.#navigations.set(key, controller)
    const order = ++this.#nextNavigation
    this.#navigationOrder.set(controller, order)
    const signal = options.signal === undefined ? controller.signal : AbortSignal.any([controller.signal, options.signal])
    const originGroup = options.sourceInstanceId === undefined ? undefined : groupContaining(session.snapshot.root, options.sourceInstanceId)?.id
    const epoch = this.#focusEpoch
    const current = (): boolean => !signal.aborted && !this.#disposed && this.#binding === binding
      && this.#navigations.get(key) === controller && findGroup(session.snapshot.root, groupId) !== undefined
      && (options.sourceInstanceId === undefined || groupContaining(session.snapshot.root, options.sourceInstanceId)?.id === originGroup)
    const claim = (id: string, root = session.snapshot.root): boolean => {
      if (!current()) return false
      const destination = groupContaining(root, id)
      if (destination === undefined || (replay !== undefined && destination.id !== groupId)) return false
      const destinationKey = `${String(workspaceId)}\u0000${destination.id}`
      const prior = this.#navigations.get(destinationKey)
      if (prior !== undefined && prior !== controller) {
        if ((this.#navigationOrder.get(prior) ?? 0) > order) return false
        prior.abort(new Error('navigation superseded'))
      }
      this.#navigations.set(destinationKey, controller)
      return true
    }
    this.#requestFocus(session, groupId, epoch, true)
    let committed = false
    const commit = (id: string, destination: RightSidebarNavigationCommit, apply?: () => void, prepared?: PreparedOpen): boolean => {
      const root = prepared?.root ?? session.snapshot.root
      if (committed || !claim(id, root)) return false
      const group = groupContaining(root, id)
      const instance = group?.instances.find(value => value.id === id) as RuntimeInstance | undefined
      if (group === undefined || instance?.availability !== 'ready'
        || (replay !== undefined && (id !== replay.id || group.id !== groupId))) return false
      const descriptor = cloneDescriptor(destination.descriptor)
      apply?.()
      committed = true
      const replacement = Object.freeze({
        ...instance,
        title: destination.title ?? instance.title,
        resourceMissing: destination.resourceMissing ?? instance.resourceMissing,
        preview: destination.pin === true ? false : instance.preview,
        restoreDescriptor: descriptor,
      })
      for (const removed of prepared?.removed ?? []) this.#forgetHistoryInstance(session, removed.group, removed.instance)
      const committedRoot = mapGroup(root, group.id, value => Object.freeze({
        ...value,
        instances: Object.freeze(value.instances.map(item => item.id === id ? replacement : item)),
        activeInstanceId: id,
      }))
      this.#write(session, { ...session.snapshot, root: committedRoot, activeGroupId: group.id })
      if (replay === undefined) this.#recordNavigation(session, group, id, descriptor)
      else {
        replay.history.entries[replay.index] = { id, descriptor }
        replay.history.cursor = replay.index
      }
      this.#ctx.layout.openDetails()
      this.#requestFocus(session, group.id, epoch, false)
      for (const removed of prepared?.removed ?? []) this.#notifyClosed(removed.instance)
      return true
    }
    const navigation: RightSidebarNavigation = Object.freeze({ signal, current,
      claim: (id: string) => claim(id),
      commit: (id: string, destination: RightSidebarNavigationCommit, apply?: () => void) => commit(id, destination, apply),
    })
    this.#preparedCommits.set(navigation, (id, destination, prepared) => commit(id, destination, undefined, prepared))
    return navigation
  }

  /** Read one group's in-memory navigation ability. */
  getNavigation(workspaceId: RightSidebarWorkspaceId, groupId: string): RightSidebarGroupNavigation {
    this.#assertAlive()
    const session = this.#workspaces.get(workspaceId)
    const live = new Set(session === undefined
      ? []
      : findGroup(session.snapshot.root, groupId)?.instances
        .filter(instance => instance.availability === 'ready').map(instance => instance.id) ?? [])
    return navigationAbility(this.#history.get(`${String(workspaceId)}\u0000${groupId}`), live)
  }

  /** Navigate a group's in-memory feature history. */
  async navigateHistory(workspaceId: RightSidebarWorkspaceId, groupId: string, direction: -1 | 1): Promise<void> {
    this.#assertMounted(workspaceId)
    const session = this.#workspace(workspaceId)
    const history = this.#history.get(`${String(workspaceId)}\u0000${groupId}`)
    if (history === undefined || history.busy) return
    const group = findGroup(session.snapshot.root, groupId)
    let targetIndex = history.cursor + direction
    let target = history.entries[targetIndex]
    let instance = group?.instances.find(value => value.id === target?.id) as RuntimeInstance | undefined
    while (target !== undefined && (instance === undefined || instance.availability !== 'ready')) {
      targetIndex += direction
      target = history.entries[targetIndex]
      instance = group?.instances.find(value => value.id === target?.id) as RuntimeInstance | undefined
    }
    if (target === undefined || instance === undefined) return
    history.busy = true
    const navigation = this.#beginNavigation(workspaceId, groupId, { sourceInstanceId: target.id }, { history, index: targetIndex, id: target.id })
    this.#notifyHistory(session)
    try {
      if (instance.onNavigate !== undefined && !sameDescriptor(instance.restoreDescriptor, target.descriptor)) {
        await instance.onNavigate(target.descriptor, navigation)
      } else {
        navigation.commit(target.id, { descriptor: target.descriptor })
      }
    } finally {
      history.busy = false
      if (!this.#disposed) this.#notifyHistory(session)
    }
  }

  /** Create the renderer face for one workspace occurrence. */
  createPanelFace(workspaceId: RightSidebarWorkspaceId): PanelInjected {
    const binding: PanelBinding = { workspaceId }
    const session = this.#workspace(workspaceId)
    this.#binding = binding
    return {
      hooks: { workbench: session.source, launchers: this.#launcherSource },
      mountWorkbench: () => () => {},
      showLauncher: () => {
        this.#assertBinding(binding)
        const group = findGroup(session.snapshot.root, session.snapshot.activeGroupId) as RightSidebarGroup
        if (group.activeInstanceId === undefined) return
        const root = mapGroup(session.snapshot.root, group.id, current => Object.freeze({
          ...current, activeInstanceId: undefined,
        }))
        this.#write(session, { ...session.snapshot, root })
      },
      launch: async launcherId => {
        this.#assertBinding(binding)
        await this.launch(workspaceId, launcherId)
      },
      activateInstance: id => {
        this.#assertBinding(binding)
        const group = groupContaining(session.snapshot.root, id)
        if (group === undefined) this.#throwUnknownInstance(workspaceId, id)
        this.#activate(session, group.id, id)
      },
      activateGroup: groupId => {
        this.#assertBinding(binding)
        if (findGroup(session.snapshot.root, groupId) === undefined) {
          throw new RightSidebarError('unknown-group', `right-sidebar: group "${groupId}" is unavailable`)
        }
        if (session.snapshot.activeGroupId !== groupId) {
          this.#cancelNavigation(session, session.snapshot.activeGroupId)
          this.#write(session, { ...session.snapshot, activeGroupId: groupId })
        }
      },
      pinInstance: id => {
        this.#assertBinding(binding)
        this.pinInstance(workspaceId, id)
      },
      closeInstance: async id => {
        this.#assertBinding(binding)
        await this.closeInstance(workspaceId, id)
      },
      navigateHistory: (groupId, direction) => {
        this.#assertBinding(binding)
        return this.navigateHistory(workspaceId, groupId, direction)
      },
      getNavigation: groupId => this.getNavigation(workspaceId, groupId),
      takeFocusRequest: () => {
        const request = this.#focusRequest
        this.#focusRequest = undefined
        return request?.workspaceId === workspaceId && request.epoch === this.#focusEpoch
          ? { groupId: request.groupId, hold: request.hold } : undefined
      },
      noteInteraction: () => { this.#focusEpoch++ },
      retryRestore: async id => {
        this.#assertBinding(binding)
        await this.#restoreInstance(workspaceId, id, true)
      },
      moveInstance: (id, target) => {
        this.#assertBinding(binding)
        this.#moveInstance(workspaceId, id, target)
      },
      setGroupTabOrientation: (groupId, orientation) => {
        this.#assertBinding(binding)
        this.#updateGroup(session, groupId, group => Object.freeze({ ...group, tabOrientation: orientation }))
      },
      setGroupVerticalRailWidth: (groupId, width) => {
        this.#assertBinding(binding)
        this.#updateGroup(session, groupId, group => Object.freeze({
          ...group, verticalRailWidth: Math.max(0, width),
        }))
      },
      setDefaultTabOrientation: orientation => {
        this.#assertBinding(binding)
        if (session.snapshot.defaultTabOrientation === orientation) return
        this.#write(session, { ...session.snapshot, defaultTabOrientation: orientation })
      },
      setSplitRatio: (splitId, ratio) => {
        this.#assertBinding(binding)
        const root = mapSplit(session.snapshot.root, splitId, split => Object.freeze({
          ...split, ratio: Math.min(1, Math.max(0, ratio)),
        }))
        if (root === session.snapshot.root) {
          throw new RightSidebarError('unknown-group', `right-sidebar: split "${splitId}" is unavailable`)
        }
        this.#write(session, { ...session.snapshot, root })
      },
    }
  }

  /** Permanently invalidate this runtime and all renderer bindings. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#binding = undefined
    this.#offViewChanges()
    this.#launchers = Object.freeze([])
    this.#restorers.clear()
    this.#notify(this.#launcherListeners)
    for (const session of this.#workspaces.values()) this.#notify(session.listeners)
    this.#launcherListeners.clear()
    this.#views = []
    this.#notify(this.#viewListeners)
    this.#viewListeners.clear()
    this.#ctx.layout.releaseDetails()
    for (const session of this.#workspaces.values()) session.listeners.clear()
    this.#workspaces.clear()
    this.#publishInstances()
    this.#instanceListeners.clear()
    this.#closing.clear()
    this.#openGenerations.clear()
    this.#history.clear()
    this.#focusRequest = undefined
    for (const controller of this.#navigations.values()) controller.abort()
    this.#navigations.clear()
  }

  #resolveOpenGroup(session: WorkspaceRecord, target: RightSidebarTarget | undefined): RightSidebarGroup | undefined {
    if (target === undefined) return findGroup(session.snapshot.root, session.snapshot.activeGroupId)
    if ('groupId' in target) {
      const group = findGroup(session.snapshot.root, target.groupId)
      if (group === undefined) {
        throw new RightSidebarError('unknown-group', `right-sidebar: group "${target.groupId}" is unavailable`)
      }
      return group
    }
    const source = groupContaining(session.snapshot.root, target.fromInstanceId)
    if (source === undefined) this.#throwUnknownInstance('', target.fromInstanceId)
    const groupId = resolveDirectionalGroup(session.snapshot.root, source.id, target.direction)
    return groupId === undefined ? undefined : findGroup(session.snapshot.root, groupId)
  }

  #assertOpenCurrent(key: string, generation: number): void {
    this.#assertAlive()
    if (this.#openGenerations.get(key) !== generation) {
      throw new RightSidebarError('superseded', 'right-sidebar: a newer open operation superseded this request')
    }
  }

  #advanceOpenGeneration(key: string): number {
    const generation = (this.#openGenerations.get(key) ?? 0) + 1
    this.#openGenerations.set(key, generation)
    return generation
  }

  async #requestClose(workspaceId: RightSidebarWorkspaceId, instance: RuntimeInstance): Promise<boolean> {
    const pending = this.#closing.get(workspaceId)?.get(instance.id)
    if (pending?.instance === instance) return pending.promise
    const promise = Promise.resolve().then(async () => instance.onClose === undefined || await instance.onClose() !== false)
    const operation: ClosingOperation = { instance, promise }
    let sessionClosing = this.#closing.get(workspaceId)
    if (sessionClosing === undefined) {
      sessionClosing = new Map()
      this.#closing.set(workspaceId, sessionClosing)
    }
    sessionClosing.set(instance.id, operation)
    void promise.finally(() => {
      const current = this.#closing.get(workspaceId)
      if (current?.get(instance.id) !== operation) return
      current.delete(instance.id)
      if (current.size === 0) this.#closing.delete(workspaceId)
    }).catch(() => {})
    return promise
  }

  #removeInstance(
    session: WorkspaceRecord,
    group: RightSidebarGroup,
    instance: RuntimeInstance,
    collapse: boolean,
  ): void {
    if (collapse) this.#cancelNavigation(session, group.id)
    this.#forgetHistoryInstance(session, group, instance)
    const historyKey = `${this.#workspaceKey(session)}\u0000${group.id}`
    const index = group.instances.indexOf(instance)
    const instances = group.instances.filter(current => current !== instance)
    const activeInstanceId = group.activeInstanceId === instance.id
      ? instances[index]?.id ?? instances[index - 1]?.id
      : group.activeInstanceId
    let root = mapGroup(session.snapshot.root, group.id, current => Object.freeze({
      ...current, instances: Object.freeze(instances), activeInstanceId,
    }))
    let activeGroupId = session.snapshot.activeGroupId
    if (collapse && instances.length === 0 && groupsOf(root).length > 1) {
      root = collapseGroup(root, group.id)
      this.#history.delete(historyKey)
      if (activeGroupId === group.id) activeGroupId = groupsOf(root)[0]?.id ?? activeGroupId
    }
    this.#write(session, { ...session.snapshot, root, activeGroupId })
    const remaining = findGroup(root, group.id)
    const workspaceId = [...this.#workspaces.entries()].find(([, value]) => value === session)?.[0]
    if (group.activeInstanceId === instance.id && remaining?.activeInstanceId !== undefined && workspaceId !== undefined) {
      this.recordNavigation(workspaceId, remaining.activeInstanceId)
    }
    this.#notifyClosed(instance)
  }

  #forgetHistoryInstance(session: WorkspaceRecord, group: RightSidebarGroup, instance: RuntimeInstance): void {
    const historyKey = `${this.#workspaceKey(session)}\u0000${group.id}`
    const history = this.#history.get(historyKey)
    if (history !== undefined) {
      const removed = history.entries.slice(0, history.cursor + 1).filter(entry => entry.id === instance.id).length
      history.entries = history.entries.filter(entry => entry.id !== instance.id)
      history.cursor = Math.min(history.cursor - removed, history.entries.length - 1)
    }
  }

  #notifyClosed(instance: RuntimeInstance): void {
    try { instance.onClosed?.() } catch (error) {
      console.error(`right-sidebar: onClosed notification failed for instance "${instance.id}":`, error)
    }
  }

  #replaceInstance(
    session: WorkspaceRecord,
    group: RightSidebarGroup,
    current: RuntimeInstance,
    replacement: RuntimeInstance,
  ): void {
    const instances = [...group.instances]
    instances[instances.indexOf(current)] = replacement
    const root = mapGroup(session.snapshot.root, group.id, value => Object.freeze({
      ...value, instances: Object.freeze(instances),
    }))
    this.#write(session, { ...session.snapshot, root })
  }

  #pin(session: WorkspaceRecord, group: RightSidebarGroup, id: string): void {
    const current = group.instances.find(instance => instance.id === id) as RuntimeInstance
    if (!current.preview) return
    this.#replaceInstance(session, group, current, Object.freeze({ ...current, preview: false }))
  }

  #activate(session: WorkspaceRecord, groupId: string, id: string, record = true): void {
    const group = findGroup(session.snapshot.root, groupId)
    if (group === undefined || !group.instances.some(instance => instance.id === id)) {
      this.#throwUnknownInstance('', id)
    }
    if (record) {
      const workspaceId = this.#workspaceKey(session) as RightSidebarWorkspaceId
      const instance = group.instances.find(value => value.id === id) as RuntimeInstance
      this.#beginNavigation(workspaceId, groupId, {}).commit(id, { descriptor: instance.restoreDescriptor })
      return
    }
    if (session.snapshot.activeGroupId === groupId && group.activeInstanceId === id) return
    const root = mapGroup(session.snapshot.root, groupId, current => Object.freeze({ ...current, activeInstanceId: id }))
    this.#write(session, { ...session.snapshot, root, activeGroupId: groupId })
  }

  /** Append one distinct committed destination and discard forward history. */
  #recordNavigation(
    session: WorkspaceRecord,
    group: RightSidebarGroup,
    id: string,
    descriptor: unknown,
  ): void {
    const key = `${this.#workspaceKey(session)}\u0000${group.id}`
    const history = this.#history.get(key) ?? { entries: [], cursor: -1, busy: false }
    const cloned = cloneDescriptor(descriptor)
    const previous = history.entries[history.cursor]
    if (previous?.id === id && sameDescriptor(previous.descriptor, cloned)) return
    history.entries.splice(history.cursor + 1)
    history.entries.push({ id, descriptor: cloned })
    history.cursor = history.entries.length - 1
    this.#history.set(key, history)
    this.#notifyHistory(session)
  }

  /** Ask the mounted panel to hand keyboard focus to one group. */
  #requestFocus(session: WorkspaceRecord, groupId: string, epoch = this.#focusEpoch, hold = false): void {
    this.#focusRequest = { workspaceId: this.#workspaceKey(session) as RightSidebarWorkspaceId, groupId, epoch, hold }
    this.#notifyHistory(session)
  }

  #cancelNavigation(session: WorkspaceRecord, groupId: string): void {
    this.#navigations.get(`${this.#workspaceKey(session)}\u0000${groupId}`)?.abort(new Error('navigation target changed'))
  }

  #moveInstance(workspaceId: RightSidebarWorkspaceId, id: string, target: RightSidebarMoveTarget): void {
    const session = this.#knownWorkspace(workspaceId, id)
    const source = groupContaining(session.snapshot.root, id) as RightSidebarGroup
    this.#cancelNavigation(session, source.id)
    const destination = findGroup(session.snapshot.root, target.groupId)
    if (destination === undefined) {
      throw new RightSidebarError('unknown-group', `right-sidebar: group "${target.groupId}" is unavailable`)
    }
    const instance = source.instances.find(current => current.id === id) as RuntimeInstance
    const moved = Object.freeze({ ...instance, preview: false })
    if (source.id === destination.id && source.instances.length === 1 && target.direction !== 'center') {
      if (moved !== instance) this.#replaceInstance(session, source, instance, moved)
      return
    }
    let root = mapGroup(session.snapshot.root, source.id, group => Object.freeze({
      ...group,
      instances: Object.freeze(group.instances.filter(current => current !== instance)),
      activeInstanceId: group.activeInstanceId === id
        ? group.instances.filter(current => current !== instance)[0]?.id
        : group.activeInstanceId,
    }))
    let activeGroupId: string
    if (target.direction === 'center') {
      const currentDestination = findGroup(root, destination.id)
      if (currentDestination === undefined) {
        throw new RightSidebarError('unknown-group', `right-sidebar: group "${destination.id}" collapsed during move`)
      }
      const instances = [...currentDestination.instances]
      const requestedIndex = target.index ?? instances.length
      const adjustedIndex = source.id === destination.id && source.instances.indexOf(instance) < requestedIndex
        ? requestedIndex - 1
        : requestedIndex
      const index = Math.min(instances.length, Math.max(0, adjustedIndex))
      instances.splice(index, 0, moved)
      root = mapGroup(root, destination.id, group => Object.freeze({
        ...group, instances: Object.freeze(instances), activeInstanceId: id,
      }))
      activeGroupId = destination.id
    } else {
      const created = this.#newGroup(session.snapshot.defaultTabOrientation, [moved], id)
      root = splitGroup(root, destination.id, target.direction, created, this.#newId('split'))
      activeGroupId = created.id
    }
    const emptied = findGroup(root, source.id)
    if (emptied?.instances.length === 0 && groupsOf(root).length > 1 && source.id !== activeGroupId) {
      root = collapseGroup(root, source.id)
    }
    this.#write(session, { ...session.snapshot, root, activeGroupId })
  }

  #updateGroup(
    session: WorkspaceRecord,
    groupId: string,
    update: (group: RightSidebarGroup) => RightSidebarGroup,
  ): void {
    if (findGroup(session.snapshot.root, groupId) === undefined) {
      throw new RightSidebarError('unknown-group', `right-sidebar: group "${groupId}" is unavailable`)
    }
    this.#write(session, { ...session.snapshot, root: mapGroup(session.snapshot.root, groupId, update) })
  }

  #reconcileViews(): void {
    if (this.#disposed) return
    const live = new Set(this.#ctx.slots.entries('rightbar.view')
      .map(entry => entry.options.id)
      .filter((id): id is string => id !== undefined))
    for (const session of this.#workspaces.values()) {
      let root = session.snapshot.root
      for (const group of groupsOf(root)) {
        const instances = group.instances.map(instance => live.has(instance.viewId)
          ? instance
          : Object.freeze({ ...(instance as RuntimeInstance), availability: 'missing' as const }))
        if (instances.some((instance, index) => instance !== group.instances[index])) {
          root = mapGroup(root, group.id, current => Object.freeze({
            ...current, instances: Object.freeze(instances),
          }))
        }
      }
      if (root !== session.snapshot.root) this.#write(session, { ...session.snapshot, root })
    }
    for (const viewId of live) void this.#restoreView(viewId)
  }

  #markViewMissing(viewId: string): void {
    for (const session of this.#workspaces.values()) {
      let root = session.snapshot.root
      for (const group of groupsOf(root)) {
        const instances = group.instances.map(instance => instance.viewId === viewId
          ? Object.freeze({
            ...(instance as RuntimeInstance), availability: 'missing' as const,
            onClose: undefined, onClosed: undefined,
          })
          : instance)
        if (instances.some((instance, index) => instance !== group.instances[index])) {
          root = mapGroup(root, group.id, current => Object.freeze({
            ...current, instances: Object.freeze(instances),
          }))
        }
      }
      if (root !== session.snapshot.root) this.#write(session, { ...session.snapshot, root })
    }
  }

  async #restoreView(viewId: string): Promise<void> {
    await Promise.all([...this.#workspaces.keys()].flatMap(workspaceId => {
      const session = this.#workspaces.get(workspaceId)
      if (session === undefined) return []
      return groupsOf(session.snapshot.root).flatMap(group => group.instances
        .filter(instance => instance.viewId === viewId && instance.availability !== 'ready')
        .map(instance => this.#restoreInstance(workspaceId, instance.id, false)))
    }))
  }

  async #restoreInstance(workspaceId: RightSidebarWorkspaceId, id: string, retry: boolean): Promise<void> {
    this.#assertAlive()
    const session = this.#knownWorkspace(workspaceId, id)
    const group = groupContaining(session.snapshot.root, id) as RightSidebarGroup
    const instance = group.instances.find(current => current.id === id) as RuntimeInstance
    if (instance.availability === 'ready' || (!retry && instance.availability === 'restoring')) return
    const restorer = this.#restorers.get(instance.viewId)
    if (restorer === undefined || !this.#isViewLive(instance.viewId) || instance.restoreDescriptor === undefined) {
      if (instance.availability !== 'missing') {
        this.#replaceInstance(session, group, instance, Object.freeze({ ...instance, availability: 'missing' }))
      }
      return
    }
    const restoring = Object.freeze({ ...instance, availability: 'restoring' as const })
    this.#replaceInstance(session, group, instance, restoring)
    try {
      const result = await restorer({
        workspaceId,
        sourceSessionId: instance.sourceSessionId,
        instanceId: instance.id,
        descriptor: instance.restoreDescriptor,
      })
      if (this.#disposed || this.#restorers.get(instance.viewId) !== restorer || !this.#isViewLive(instance.viewId)) return
      const currentGroup = groupContaining(session.snapshot.root, id)
      const current = currentGroup?.instances.find(candidate => candidate.id === id)
      if (currentGroup === undefined || current !== restoring) return
      this.#replaceInstance(session, currentGroup, restoring, Object.freeze({
        ...restoring, availability: 'ready', onClose: result?.onClose, onClosed: result?.onClosed,
        onNavigate: result?.onNavigate,
      }))
      try { result?.onRestored?.() } catch (error) {
        console.error(`right-sidebar: onRestored notification failed for instance "${instance.id}":`, error)
      }
    } catch {
      if (this.#disposed) return
      const currentGroup = groupContaining(session.snapshot.root, id)
      const current = currentGroup?.instances.find(candidate => candidate.id === id)
      if (currentGroup !== undefined && current === restoring) {
        this.#replaceInstance(session, currentGroup, restoring, Object.freeze({
          ...restoring, availability: 'failed',
        }))
      }
    }
  }

  #isViewLive(viewId: string): boolean {
    return this.#ctx.slots.entries('rightbar.view').some(entry => entry.options.id === viewId)
  }

  #assertView(viewId: string): void {
    if (!this.#isViewLive(viewId)) {
      throw new RightSidebarError('unknown-view', `right-sidebar: view "${viewId}" is not registered`)
    }
  }

  #assertBinding(binding: PanelBinding): void {
    this.#assertAlive()
    if (this.#binding !== binding) {
      throw new RightSidebarError('not-mounted', 'right-sidebar: renderer binding is not mounted')
    }
  }

  #assertMounted(workspaceId: RightSidebarWorkspaceId): void {
    this.#assertAlive()
    if (this.#binding === undefined) {
      throw new RightSidebarError('not-mounted', 'right-sidebar: no details panel is mounted')
    }
    if (this.#binding.workspaceId !== workspaceId) {
      throw new RightSidebarError(
        'workspace-mismatch',
        `right-sidebar: mounted workspace "${String(this.#binding.workspaceId)}" does not match "${String(workspaceId)}"`,
      )
    }
  }

  #assertAlive(): void {
    if (this.#disposed) throw new RightSidebarError('disposed', 'right-sidebar: client runtime is disposed')
  }

  #knownWorkspace(workspaceId: RightSidebarWorkspaceId, instanceId: string): WorkspaceRecord {
    const session = this.#workspaces.get(workspaceId)
    if (session === undefined || groupContaining(session.snapshot.root, instanceId) === undefined) {
      this.#throwUnknownInstance(workspaceId, instanceId)
    }
    return session
  }

  #throwUnknownInstance(workspaceId: RightSidebarWorkspaceId | '', instanceId: string): never {
    throw new RightSidebarError(
      'unknown-instance',
      `right-sidebar: instance "${instanceId}" is not open for workspace "${String(workspaceId)}"`,
    )
  }

  #workspace(workspaceId: RightSidebarWorkspaceId): WorkspaceRecord {
    const existing = this.#workspaces.get(workspaceId)
    if (existing !== undefined) return existing
    const restored = this.#persisted[String(workspaceId)]
    const snapshot = restored === undefined ? this.#newWorkbench() : hydrateWorkbench(restored)
    this.#reserveIdentities(snapshot.root)
    const listeners = new Set<() => void>()
    const record: WorkspaceRecord = {
      snapshot,
      listeners,
      source: {
        getSnapshot: () => record.snapshot,
        subscribe: listener => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      },
    }
    this.#workspaces.set(workspaceId, record)
    this.#publishInstances()
    for (const viewId of this.#restorers.keys()) void this.#restoreView(viewId)
    return record
  }

  #newWorkbench(): RightSidebarWorkbench {
    const group = this.#newGroup('horizontal')
    return Object.freeze({ root: group, activeGroupId: group.id, defaultTabOrientation: 'horizontal' })
  }

  #newGroup(
    orientation: RightSidebarTabOrientation,
    instances: readonly RightSidebarInstance[] = [],
    activeInstanceId?: string,
  ): RightSidebarGroup {
    return Object.freeze({
      kind: 'group',
      id: this.#newId('group'),
      tabOrientation: orientation,
      verticalRailWidth: DEFAULT_RAIL_WIDTH,
      instances: Object.freeze([...instances]),
      activeInstanceId,
    })
  }

  #newId(prefix: 'group' | 'split'): string {
    return `${prefix}-${this.#nextIdentity++}`
  }

  #reserveIdentities(root: RightSidebarLayoutNode): void {
    const visit = (node: RightSidebarLayoutNode): void => {
      const match = /-(\d+)$/.exec(node.id)
      if (match !== null) this.#nextIdentity = Math.max(this.#nextIdentity, Number(match[1]) + 1)
      if (node.kind === 'split') { visit(node.first); visit(node.second) }
    }
    visit(root)
  }

  #notifyHistory(session: WorkspaceRecord): void {
    session.snapshot = Object.freeze({ ...session.snapshot })
    this.#notify(session.listeners)
  }

  #write(session: WorkspaceRecord, snapshot: RightSidebarWorkbench): void {
    session.snapshot = Object.freeze(snapshot)
    this.#persisted[this.#workspaceKey(session)] = persistWorkbench(snapshot)
    writePersisted(this.#persisted)
    this.#publishInstances()
    this.#notify(session.listeners)
  }

  #publishInstances(): void {
    this.#instanceMembership = Object.freeze([...this.#workspaces].flatMap(([workspaceId, workspace]) =>
      groupsOf(workspace.snapshot.root).flatMap(group => group.instances.map(value => {
        const instance = value as RuntimeInstance
        return Object.freeze({ workspaceId, sourceSessionId: instance.sourceSessionId,
          id: instance.id, viewId: instance.viewId, groupId: group.id,
          active: group.activeInstanceId === instance.id, descriptor: instance.restoreDescriptor,
          availability: instance.availability })
      }))))
    this.#notify(this.#instanceListeners)
  }

  #workspaceKey(record: WorkspaceRecord): string {
    for (const [workspaceId, candidate] of this.#workspaces) {
      if (candidate === record) return String(workspaceId)
    }
    throw new Error('right-sidebar: workspace record is not registered')
  }

  #notify(listeners: ReadonlySet<() => void>): void {
    for (const listener of [...listeners]) {
      try { listener() } catch (error) { console.error('right-sidebar: workbench subscriber failed:', error) }
    }
  }
}

function navigationAbility(
  history: GroupHistory | undefined,
  liveIds: ReadonlySet<string>,
): RightSidebarGroupNavigation {
  return {
    canGoBack: history !== undefined && history.entries.slice(0, history.cursor).some(entry => liveIds.has(entry.id)),
    canGoForward: history !== undefined && history.entries.slice(history.cursor + 1).some(entry => liveIds.has(entry.id)),
    busy: history?.busy ?? false,
  }
}

function targetKey(target: RightSidebarTarget | undefined, activeGroupId: string): string {
  if (target === undefined) return `group:${activeGroupId}`
  return 'groupId' in target
    ? `group:${target.groupId}`
    : `instance:${target.fromInstanceId}:${target.direction}`
}

function cloneDescriptor(value: unknown): unknown {
  if (value === undefined) return undefined
  try {
    const encoded = JSON.stringify(value)
    if (encoded === undefined) throw new Error('not JSON data')
    return JSON.parse(encoded)
  } catch {
    throw new RightSidebarError(
      'invalid-restore-descriptor',
      'right-sidebar: restoreDescriptor must be JSON-safe data',
    )
  }
}

function persistWorkbench(workbench: RightSidebarWorkbench): PersistedWorkbench {
  const persistNode = (node: RightSidebarLayoutNode): PersistedNode => {
    if (node.kind === 'split') {
      return {
        kind: 'split', id: node.id, axis: node.axis, ratio: node.ratio,
        first: persistNode(node.first), second: persistNode(node.second),
      }
    }
    return {
      kind: 'group',
      id: node.id,
      tabOrientation: node.tabOrientation,
      verticalRailWidth: node.verticalRailWidth,
      instances: node.instances.map(value => {
        const instance = value as RuntimeInstance
        return {
          id: instance.id,
          ...(instance.sourceSessionId === undefined ? {} : { sourceSessionId: instance.sourceSessionId }),
          viewId: instance.viewId,
          title: instance.title,
          preview: instance.preview,
          ...(instance.restoreDescriptor === undefined ? {} : { restoreDescriptor: instance.restoreDescriptor }),
        }
      }),
      ...(node.activeInstanceId === undefined ? {} : { activeInstanceId: node.activeInstanceId }),
    }
  }
  return {
    root: persistNode(workbench.root),
    activeGroupId: workbench.activeGroupId,
    defaultTabOrientation: workbench.defaultTabOrientation,
  }
}

function hydrateWorkbench(value: PersistedWorkbench, legacySessionId?: RightSidebarSessionId): RightSidebarWorkbench {
  const hydrateNode = (node: PersistedNode): RightSidebarLayoutNode => {
    if (node.kind === 'split') {
      return Object.freeze({ ...node, first: hydrateNode(node.first), second: hydrateNode(node.second) })
    }
    return Object.freeze({
      ...node,
      activeInstanceId: node.activeInstanceId,
      instances: Object.freeze(node.instances.map(instance => Object.freeze({
        // A restored tab has no feature state yet, so it never carries a stale subject-missing marking.
        ...instance, sourceSessionId: instance.sourceSessionId ?? legacySessionId, resourceMissing: false, availability: 'missing' as const,
      }))),
    })
  }
  return Object.freeze({ ...value, root: hydrateNode(value.root) })
}

function readPersisted(): Record<string, PersistedWorkbench> {
  let raw: string | null | undefined
  try {
    raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    if (raw === null || raw === undefined) return {}
    const parsed = JSON.parse(raw)
    if (!isPersistedPayload(parsed)) throw new Error('invalid persisted workbench')
    return { ...parsed.workspaces }
  } catch (error) {
    if (raw !== null && raw !== undefined) {
      try { globalThis.localStorage?.setItem(INVALID_STORAGE_KEY, raw) } catch {
        // The primary value remains untouched when storage also refuses the recovery copy.
      }
    }
    console.error(`right-sidebar: persisted workbench was rejected; original retained at ${INVALID_STORAGE_KEY}:`, error)
    return {}
  }
}

function writePersisted(sessions: Readonly<Record<string, PersistedWorkbench>>): void {
  try {
    const payload: PersistedPayload = { version: 2, workspaces: sessions }
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch (error) {
    console.error('right-sidebar: persisted workbench could not be written:', error)
  }
}

function isPersistedPayload(value: unknown): value is PersistedPayload {
  if (!isRecord(value) || value.version !== 2 || !isRecord(value.workspaces)) return false
  return Object.values(value.workspaces).every(isPersistedWorkbench)
}

function isPersistedWorkbench(value: unknown): value is PersistedWorkbench {
  if (!isRecord(value)
    || !isNode(value.root)
    || typeof value.activeGroupId !== 'string'
    || !isOrientation(value.defaultTabOrientation)) return false
  const groups = persistedGroups(value.root)
  const nodeIds = persistedNodeIds(value.root)
  const instanceIds = groups.flatMap(group => group.instances.map(instance => instance.id))
  return groups.some(group => group.id === value.activeGroupId)
    && new Set(nodeIds).size === nodeIds.length
    && new Set(instanceIds).size === instanceIds.length
    && groups.every(group => group.instances.filter(instance => instance.preview).length <= 1)
}

function persistedGroups(root: PersistedNode): readonly PersistedGroup[] {
  return root.kind === 'group'
    ? [root]
    : [...persistedGroups(root.first), ...persistedGroups(root.second)]
}

function persistedNodeIds(root: PersistedNode): readonly string[] {
  return root.kind === 'group'
    ? [root.id]
    : [root.id, ...persistedNodeIds(root.first), ...persistedNodeIds(root.second)]
}

function isNode(value: unknown): value is PersistedNode {
  if (!isRecord(value) || typeof value.id !== 'string') return false
  if (value.kind === 'split') {
    return (value.axis === 'horizontal' || value.axis === 'vertical')
      && typeof value.ratio === 'number' && Number.isFinite(value.ratio)
      && value.ratio >= 0 && value.ratio <= 1
      && isNode(value.first) && isNode(value.second)
  }
  if (value.kind !== 'group') return false
  if (!isOrientation(value.tabOrientation)
    || typeof value.verticalRailWidth !== 'number'
    || !Number.isFinite(value.verticalRailWidth)
    || value.verticalRailWidth < 0
    || !Array.isArray(value.instances)
    || !value.instances.every(isPersistedInstance)) return false
  return value.activeInstanceId === undefined
    || (typeof value.activeInstanceId === 'string'
      && value.instances.some(instance => instance.id === value.activeInstanceId))
}

function isPersistedInstance(value: unknown): value is PersistedInstance {
  return isRecord(value)
    && typeof value.id === 'string'
    && (value.sourceSessionId === undefined || typeof value.sourceSessionId === 'string')
    && typeof value.viewId === 'string'
    && typeof value.title === 'string'
    && typeof value.preview === 'boolean'
}

function isOrientation(value: unknown): value is RightSidebarTabOrientation {
  return value === 'horizontal' || value === 'vertical'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sameDescriptor(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function readLegacyPersisted(): Record<string, PersistedWorkbench> {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY)
    if (raw === null) return {}
    const value: unknown = JSON.parse(raw)
    if (!isRecord(value) || value.version !== 1 || !isRecord(value.sessions)) return {}
    return Object.fromEntries(Object.entries(value.sessions).filter((entry): entry is [string, PersistedWorkbench] => isPersistedWorkbench(entry[1])))
  } catch (error) {
    console.error('right-sidebar: legacy layouts are unreadable; originals retained:', error)
    return {}
  }
}
