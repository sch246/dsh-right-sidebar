/** Public and renderer-facing contracts of the grouped right-sidebar workbench. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'

/** Host registry workspace identity accepted by the right-sidebar client service. */
export type RightSidebarWorkspaceId = WorkspaceId

/** Originating Session retained independently by a feature descriptor. */
export type RightSidebarSessionId = SessionId

/** Stable failure categories raised by right-sidebar operations. */
export type RightSidebarErrorCode =
  | 'not-mounted'
  | 'workspace-mismatch'
  | 'unknown-launcher'
  | 'duplicate-launcher'
  | 'duplicate-restorer'
  | 'unknown-view'
  | 'unknown-instance'
  | 'unknown-group'
  | 'preview-vetoed'
  | 'close-vetoed'
  | 'superseded'
  | 'invalid-restore-descriptor'
  | 'disposed'

/** Validation failure from a right-sidebar workbench operation. */
export class RightSidebarError extends Error {
  /** @param code - Stable category. @param message - Operator diagnostic. */
  constructor(readonly code: RightSidebarErrorCode, message: string) {
    super(message)
    this.name = 'RightSidebarError'
  }
}

/** Horizontal or browser-style vertical tabs. */
export type RightSidebarTabOrientation = 'horizontal' | 'vertical'
/** Direction from a source instance to an existing or newly split group. */
export type RightSidebarDirection = 'center' | 'left' | 'right' | 'up' | 'down'
/** Explicit or relative destination understood by the layout owner. */
export type RightSidebarTarget =
  | { readonly groupId: string }
  | { readonly fromInstanceId: string; readonly direction: RightSidebarDirection }

/** One cancellable navigation, shared by preparation and synchronous destination commit. */
export interface RightSidebarNavigation {
  readonly signal: AbortSignal
  /** Whether this request still owns its source group and mounted workspace. */
  current(): boolean
  /** Claim a resolved instance without displacing a newer destination request. */
  claim(id: string): boolean
  /** Apply prepared feature state, reveal the sidebar and activate the destination group/tab if this request is current. */
  commit(id: string, destination: RightSidebarNavigationCommit, apply?: () => void): boolean
}

/** Origin, placement and cancellation of a navigation request. */
export interface RightSidebarNavigationOptions {
  readonly request?: object
  readonly sourceInstanceId?: string
  readonly target?: RightSidebarTarget
  readonly signal?: AbortSignal
}

/** Placement and preview intent; callers may share a navigation started before resolution. */
export interface RightSidebarOpenOptions {
  /** Atomically replace this captured occurrence after its close decision; omission of target retains its group and strip index. */
  replaceInstanceId?: string
  target?: RightSidebarTarget
  preview?: boolean
  navigation?: RightSidebarNavigation
}

/** One committed destination for an existing instance. */
export interface RightSidebarNavigationCommit {
  /** JSON-safe destination state after the feature committed its view. */
  descriptor: unknown
  /** Replacement tab title. */
  title?: string
  /** Replacement subject-missing marking; omission retains the current marking. */
  resourceMissing?: boolean
  /** Permanently exempt the committed instance from preview replacement. */
  pin?: boolean
}

/** Current in-memory navigation ability of one group. */
export interface RightSidebarGroupNavigation {
  /** True while a ready instance exists before the cursor. */
  readonly canGoBack: boolean
  /** True while a ready instance exists after the cursor. */
  readonly canGoForward: boolean
  /** True while the group is replaying a destination. */
  readonly busy: boolean
}

/** One feature-owned entry on the launcher home. */
export interface RightSidebarLauncher {
  /** Stable launcher identity. */
  id: string
  /** Display label or a callback that resolves it at render time. */
  label: string | (() => string)
  /** Open feature content for one workspace. */
  open: (workspaceId: RightSidebarWorkspaceId, selection?: unknown) => void | Promise<void>
}

/** Values required to open one workbench instance. */
export interface RightSidebarInstanceInput {
  /** Stable identity within the workspace. */
  id: string
  /** Originating Session for feature operations, independent of workspace ownership. */
  sourceSessionId?: RightSidebarSessionId
  /** Id of a live `rightbar.view` renderer registration. */
  viewId: string
  /** User-facing tab title. */
  title: string
  /** True while the feature's own subject no longer exists; the tab marks the title accordingly. */
  resourceMissing?: boolean
  /** JSON-safe feature descriptor used after browser reload. */
  restoreDescriptor?: unknown
  /** Return `false` to veto closure; rejection leaves the instance open. */
  onClose?: () => boolean | Promise<boolean>
  /** Release feature state after this exact instance is authoritatively removed. */
  onClosed?: () => void
  /** Apply a saved navigation descriptor while keeping the instance open. */
  onNavigate?: (descriptor: unknown, navigation: RightSidebarNavigation) => boolean | Promise<boolean>
}

/** Mutable presentation fields of an existing instance. */
export interface RightSidebarInstanceUpdate {
  /** Replacement tab title. */
  title?: string
  /** Replacement subject-missing marking; omission retains the current marking. */
  resourceMissing?: boolean
  /** JSON-safe restoration checkpoint; property presence replaces or clears it. */
  restoreDescriptor?: unknown
}

/** Same-instance renderer replacement fields. */
export interface RightSidebarInstanceViewUpdate {
  /** Id of the replacement live renderer. */
  viewId: string
  /** Optional replacement title. */
  title?: string
  /** JSON-safe descriptor for restoration through the replacement renderer. */
  restoreDescriptor?: unknown
  /** Replacement close decision callback. */
  onClose?: () => boolean | Promise<boolean>
  /** Replacement notification after authoritative removal. */
  onClosed?: () => void
  /** Apply a saved navigation descriptor while keeping the instance open. */
  onNavigate?: (descriptor: unknown, navigation: RightSidebarNavigation) => boolean | Promise<boolean>
}

/** Feature callback input for a persisted instance. */
export interface RightSidebarRestoreContext {
  readonly workspaceId: RightSidebarWorkspaceId
  /** Originating Session persisted with the instance, including explicit legacy imports. */
  readonly sourceSessionId?: RightSidebarSessionId
  readonly instanceId: string
  readonly descriptor: unknown
}

/** Runtime-only values installed after feature state is reconstructed. */
export interface RightSidebarRestoreResult {
  /** Decide whether a restored instance may close. */
  readonly onClose?: () => boolean | Promise<boolean>
  /** Release restored feature state after authoritative removal. */
  readonly onClosed?: () => void
  /** Observe that this exact restoration was authoritatively committed ready. */
  readonly onRestored?: () => void
  /** Apply a saved navigation descriptor while keeping the instance open. */
  readonly onNavigate?: (descriptor: unknown, navigation: RightSidebarNavigation) => boolean | Promise<boolean>
}

/** Reconstruct one feature-owned instance from its persisted descriptor. */
export type RightSidebarRestorer = (
  context: RightSidebarRestoreContext,
) => void | RightSidebarRestoreResult | Promise<void | RightSidebarRestoreResult>

/** Read-only membership derived from the sole workspace layout. */
export interface RightSidebarInstanceMembership {
  readonly workspaceId: RightSidebarWorkspaceId
  readonly sourceSessionId?: RightSidebarSessionId
  readonly id: string
  readonly viewId: string
  readonly groupId: string
  readonly active: boolean
  readonly descriptor: unknown
  readonly availability: RightSidebarInstanceAvailability
}

/** Public `ctx.rightSidebar` face for launchers and grouped workspace instances. */
export interface RightSidebarService {
  /** Reference-stable projection invalidated after authoritative instance/layout commits. */
  readonly instances: HostObservable<readonly RightSidebarInstanceMembership[]>
  /** Current Host registry workspace; absence forbids attributed mutations. */
  readonly currentWorkspace: HostObservable<RightSidebarWorkspaceId | undefined>
  /** List attributable saved Session layouts without selecting or deleting them. */
  listLegacyLayouts(workspaceId: RightSidebarWorkspaceId): readonly RightSidebarSessionId[]
  /** Import a selected Session layout into an empty workspace; original storage and drafts remain intact. */
  importLegacyLayout(workspaceId: RightSidebarWorkspaceId, sessionId: RightSidebarSessionId): void
  /** Register one feature launcher and return its idempotent disposer. */
  registerLauncher(launcher: RightSidebarLauncher): () => void
  /** Register one restoration callback for a renderer id. */
  registerRestorer(viewId: string, restore: RightSidebarRestorer): () => void
  /** Invoke one live launcher for the mounted workspace. */
  launch(workspaceId: RightSidebarWorkspaceId, launcherId: string, selection?: unknown): Promise<void>
  /** Add or activate one instance and return its actual destination group. */
  openInstance(
    workspaceId: RightSidebarWorkspaceId,
    instance: RightSidebarInstanceInput,
    options?: RightSidebarOpenOptions,
  ): Promise<string>
  /** Read the current bound workspace destination group, including its empty launcher group. */
  getActiveGroup(workspaceId: RightSidebarWorkspaceId): string
  /** Return the group that owns an existing instance. */
  getInstanceGroup(workspaceId: RightSidebarWorkspaceId, id: string): string
  /** Resolve an existing group without changing layout. */
  resolveTarget(workspaceId: RightSidebarWorkspaceId, target: RightSidebarTarget): string | undefined
  /** Activate an existing instance and reveal details. */
  activateInstance(workspaceId: RightSidebarWorkspaceId, id: string): void
  /** Permanently exempt an instance from preview replacement. */
  pinInstance(workspaceId: RightSidebarWorkspaceId, id: string): void
  /** Update title or restoration checkpoint without changing group, order or selection. */
  updateInstance(workspaceId: RightSidebarWorkspaceId, id: string, update: RightSidebarInstanceUpdate): void
  /** Replace a renderer without changing instance identity, group or order. */
  switchInstanceView(
    workspaceId: RightSidebarWorkspaceId,
    id: string,
    update: RightSidebarInstanceViewUpdate,
  ): void
  /** Ask an instance to close and remove it unless its callback vetoes. */
  closeInstance(workspaceId: RightSidebarWorkspaceId, id: string): Promise<void>
  /** Record the current feature navigation state for an instance. */
  recordNavigation(workspaceId: RightSidebarWorkspaceId, id: string): void
  /** Start or reuse an in-flight request before resolving its destination. */
  beginNavigation(workspaceId: RightSidebarWorkspaceId, options?: RightSidebarNavigationOptions): RightSidebarNavigation
  /** Read one group's current in-memory navigation ability without changing it. */
  getNavigation(workspaceId: RightSidebarWorkspaceId, groupId: string): RightSidebarGroupNavigation
  /** Move within the owning group's in-memory navigation history. */
  navigateHistory(workspaceId: RightSidebarWorkspaceId, groupId: string, direction: -1 | 1): Promise<void>
}

/** Owner props passed to one static view renderer. */
export interface RightbarViewOwnerProps {
  /** Opaque feature instance identity used to resolve feature-owned state. */
  instanceId: string
}

/** Current ability to render a restored instance. */
export type RightSidebarInstanceAvailability = 'ready' | 'missing' | 'restoring' | 'failed'

/** Immutable instance fields rendered by the workbench shell. */
export interface RightSidebarInstance {
  readonly id: string
  /** Originating Session retained through workspace selection and reload. */
  readonly sourceSessionId?: RightSidebarSessionId
  readonly viewId: string
  readonly title: string
  readonly preview: boolean
  /** True while the feature reports that its own subject no longer exists. */
  readonly resourceMissing: boolean
  readonly availability: RightSidebarInstanceAvailability
}

/** One leaf in the sole workspace layout tree. */
export interface RightSidebarGroup {
  readonly kind: 'group'
  readonly id: string
  readonly tabOrientation: RightSidebarTabOrientation
  readonly verticalRailWidth: number
  readonly instances: readonly RightSidebarInstance[]
  readonly activeInstanceId: string | undefined
}

/** One resizable branch in the sole workspace layout tree. */
export interface RightSidebarSplit {
  readonly kind: 'split'
  readonly id: string
  readonly axis: 'horizontal' | 'vertical'
  readonly ratio: number
  readonly first: RightSidebarLayoutNode
  readonly second: RightSidebarLayoutNode
}

/** Recursive workspace layout node. */
export type RightSidebarLayoutNode = RightSidebarGroup | RightSidebarSplit

/** Current runtime-owned projection for one workspace. */
export interface RightSidebarWorkbench {
  readonly root: RightSidebarLayoutNode
  readonly activeGroupId: string
  readonly defaultTabOrientation: RightSidebarTabOrientation
}

/** Launcher row consumed by the launcher home. */
export interface RightSidebarLauncherEntry {
  readonly id: string
  readonly label: string | (() => string)
}

/** Drop destination produced by panel hit testing. */
export interface RightSidebarMoveTarget {
  readonly groupId: string
  readonly direction: RightSidebarDirection
  readonly index?: number
}

/** Injected face of the details-column panel entry. */
export interface PanelInjected {
  hooks: {
    /** Runtime-owned workbench state for the renderer-bound workspace. */
    workbench: HostObservable<RightSidebarWorkbench>
    /** Live launcher registration ledger. */
    launchers: HostObservable<readonly RightSidebarLauncherEntry[]>
  }
  /** Activate this renderer binding while the panel is mounted. */
  mountWorkbench(): () => void
  /** Select launcher home in the active group. */
  showLauncher(): void
  /** Invoke a launcher for this renderer binding. */
  launch(launcherId: string): Promise<void>
  /** Activate one instance for this renderer binding. */
  activateInstance(id: string): void
  /** Make one leaf the destination for launcher and default-open operations. */
  activateGroup(groupId: string): void
  /** Permanently pin an instance. */
  pinInstance(id: string): void
  /** Close one instance for this renderer binding. */
  closeInstance(id: string): Promise<void>
  /** Retry persisted feature-state reconstruction. */
  retryRestore(id: string): Promise<void>
  /** Move or split one instance, pinning it after placement. */
  moveInstance(id: string, target: RightSidebarMoveTarget): void
  /** Change one group's tab orientation. */
  setGroupTabOrientation(groupId: string, orientation: RightSidebarTabOrientation): void
  /** Retain one group's vertical rail width. */
  setGroupVerticalRailWidth(groupId: string, width: number): void
  /** Change the default used by subsequently created groups. */
  setDefaultTabOrientation(orientation: RightSidebarTabOrientation): void
  /** Resize one split branch. */
  setSplitRatio(splitId: string, ratio: number): void
  /** Navigate the group's in-memory feature history. */
  navigateHistory(groupId: string, direction: -1 | 1): Promise<void>
  /** Return whether the group can navigate and whether navigation is pending. */
  getNavigation(groupId: string): RightSidebarGroupNavigation
  /** Take the newest focus handoff requested by a committed navigation. */
  takeFocusRequest(): { readonly groupId: string; readonly hold: boolean } | undefined
  /** Invalidate focus handoffs after a new user interaction. */
  noteInteraction(): void
}

/** Injected face of the application navbar toggle. */
export interface ToggleInjected {
  /** Toggle the details column through ctx.layout. */
  toggleDetails(detailsOpen: boolean): void
  /** Toggle whether details occupies all space after the left sidebar. */
  toggleDetailsMaximized(): void
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Right-sidebar workbench service; Host layout state stays private. */
    rightSidebar: RightSidebarService
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Optional live title, dispatched by the same viewId as the body renderer. */
    'rightbar.title': { kind: 'list'; scope: 'root'; owner: RightbarViewOwnerProps }
    /** Static renderer selected by each runtime-owned instance. */
    'rightbar.view': {
      kind: 'list'
      scope: 'root'
      owner: RightbarViewOwnerProps
    }
  }
}
