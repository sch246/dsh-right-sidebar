/** Browser entry for the right-sidebar launcher and multi-instance workbench. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { WorkspaceWorkbench, type WorkspaceWorkbenchInjected } from './WorkspaceWorkbench'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import { RightSidebarToggle } from './RightSidebarToggle'
import { RightSidebarRuntime } from './service'
import { en, NS, zh } from './locales'
import { PANEL_CSS } from './panel.css'
import type {
  RightSidebarGroupNavigation,
  RightSidebarInstanceInput,
  RightSidebarInstanceUpdate,
  RightSidebarInstanceViewUpdate,
  RightSidebarLauncher,
  RightSidebarNavigationCommit,
  RightSidebarNavigation,
  RightSidebarNavigationOptions,
  RightSidebarOpenOptions,
  RightSidebarRestorer,
  RightSidebarService,
  RightSidebarWorkspaceId,
  RightSidebarSessionId,
  RightSidebarTarget,
  ToggleInjected,
} from './contract'

export {
  RightSidebarError,
  type RightSidebarErrorCode,
  type RightSidebarInstance,
  type RightSidebarInstanceMembership,
  type RightSidebarInstanceInput,
  type RightSidebarInstanceUpdate,
  type RightSidebarInstanceViewUpdate,
  type RightSidebarDirection,
  type RightSidebarGroup,
  type RightSidebarGroupNavigation,
  type RightSidebarInstanceAvailability,
  type RightSidebarLayoutNode,
  type RightSidebarLauncher,
  type RightSidebarNavigationCommit,
  type RightSidebarNavigation,
  type RightSidebarNavigationOptions,
  type RightSidebarOpenOptions,
  type RightSidebarRestoreContext,
  type RightSidebarRestoreResult,
  type RightSidebarRestorer,
  type RightSidebarService,
  type RightSidebarWorkspaceId,
  type RightSidebarSessionId,
  type RightSidebarSplit,
  type RightSidebarTabOrientation,
  type RightSidebarTarget,
  type RightbarViewOwnerProps,
} from './contract'

/** Required services: renderer-owned slots, locale, and official layout actions. */
export const inject = ['slots', 'locale', 'layout', 'workspaces', 'uiSession']

/**
 * Install the workbench, public service, navbar control and owned resources.
 * @param ctx - Client Cordis context.
 */
export function apply(ctx: ClientContext): void {
  const runtime = new RightSidebarRuntime(ctx)
  const service: RightSidebarService = Object.freeze({
    currentWorkspace: runtime.currentWorkspace,
    instances: runtime.instances,
    listLegacyLayouts: (workspaceId: RightSidebarWorkspaceId) => runtime.listLegacyLayouts(workspaceId),
    importLegacyLayout: (workspaceId: RightSidebarWorkspaceId, sessionId: RightSidebarSessionId) => { runtime.importLegacyLayout(workspaceId, sessionId) },
    registerLauncher: (launcher: RightSidebarLauncher): (() => void) =>
      runtime.registerLauncher(launcher),
    registerRestorer: (viewId: string, restore: RightSidebarRestorer): (() => void) =>
      runtime.registerRestorer(viewId, restore),
    launch: async (
      workspaceId: RightSidebarWorkspaceId,
      launcherId: string,
      selection?: unknown,
    ): Promise<void> => runtime.launch(workspaceId, launcherId, selection),
    openInstance: (
      workspaceId: RightSidebarWorkspaceId,
      instance: RightSidebarInstanceInput,
      options?: RightSidebarOpenOptions,
    ): Promise<string> => runtime.openInstance(workspaceId, instance, options),
    getActiveGroup: (workspaceId: RightSidebarWorkspaceId): string => runtime.getActiveGroup(workspaceId),
    getInstanceGroup: (workspaceId: RightSidebarWorkspaceId, id: string): string =>
      runtime.getInstanceGroup(workspaceId, id),
    resolveTarget: (workspaceId: RightSidebarWorkspaceId, target: RightSidebarTarget): string | undefined =>
      runtime.resolveTarget(workspaceId, target),
    activateInstance: (workspaceId: RightSidebarWorkspaceId, id: string): void => {
      runtime.activateInstance(workspaceId, id)
    },
    pinInstance: (workspaceId: RightSidebarWorkspaceId, id: string): void => {
      runtime.pinInstance(workspaceId, id)
    },
    updateInstance: (
      workspaceId: RightSidebarWorkspaceId,
      id: string,
      update: RightSidebarInstanceUpdate,
    ): void => {
      runtime.updateInstance(workspaceId, id, update)
    },
    switchInstanceView: (
      workspaceId: RightSidebarWorkspaceId,
      id: string,
      update: RightSidebarInstanceViewUpdate,
    ): void => {
      runtime.switchInstanceView(workspaceId, id, update)
    },
    closeInstance: (workspaceId: RightSidebarWorkspaceId, id: string): Promise<void> =>
      runtime.closeInstance(workspaceId, id),
    recordNavigation: (workspaceId: RightSidebarWorkspaceId, id: string): void => {
      runtime.recordNavigation(workspaceId, id)
    },
    beginNavigation: (workspaceId: RightSidebarWorkspaceId, options?: RightSidebarNavigationOptions): RightSidebarNavigation =>
      runtime.beginNavigation(workspaceId, options),
    getNavigation: (workspaceId: RightSidebarWorkspaceId, groupId: string): RightSidebarGroupNavigation =>
      runtime.getNavigation(workspaceId, groupId),
    navigateHistory: (workspaceId: RightSidebarWorkspaceId, groupId: string, direction: -1 | 1): Promise<void> =>
      runtime.navigateHistory(workspaceId, groupId, direction),
  })

  const disposeService = ctx.reflect.provide('rightSidebar', service)
  ctx.effect(() => () => { void disposeService() }, 'right-sidebar: public service')
  ctx.effect(() => {
    const sync = (): void => {
      const sessionId = ctx.uiSession.adapter.current.getSnapshot().key
      const workspaceId = sessionId === undefined ? undefined : ctx.workspaces.list.getSnapshot().items
        .find(workspace => workspace.sessionIds.some(id => id === sessionId))?.workspaceId
      runtime.selectWorkspace(workspaceId)
    }
    const offCurrent = ctx.uiSession.adapter.current.subscribe(sync)
    const offWorkspaces = ctx.workspaces.list.subscribe(sync)
    sync()
    return () => { offCurrent(); offWorkspaces() }
  }, 'right-sidebar: Host workspace binding')
  ctx.effect(() => () => { runtime.dispose() }, 'right-sidebar: dispose workbench runtime')

  ctx.effect(() => {
    const offLocale = ctx.locale.register(NS, { zh, en })
    const style = document.createElement('style')
    style.dataset.pluginCss = '@dsh-external/dsh-right-sidebar'
    style.textContent = PANEL_CSS
    document.head.appendChild(style)
    return () => {
      offLocale()
      style.remove()
    }
  }, 'right-sidebar: locale + styles')

  ctx.slots.inject('details', () => ctx.slots.register({
    name: 'details',
    priority: -1,
    locale: NS,
    children: {
      'rightbar.view': { kind: 'list', scope: 'root' },
      'rightbar.title': { kind: 'list', scope: 'root' },
    },
    inject: (): WorkspaceWorkbenchInjected => ({ hooks: { workbenchViews: runtime.workbenchViews, currentWorkspace: runtime.currentWorkspace },
      listLegacyLayouts: (workspaceId: RightSidebarWorkspaceId) => runtime.listLegacyLayouts(workspaceId),
      importLegacyLayout: (workspaceId: RightSidebarWorkspaceId, sessionId: RightSidebarSessionId) => { runtime.importLegacyLayout(workspaceId, sessionId) },
    }),
  }, WorkspaceWorkbench))

  ctx.slots.inject('shell.navbar.action', () => ctx.slots.register({
    name: 'shell.navbar.action',
    id: 'right-sidebar-toggle',
    order: 100,
    locale: NS,
    inject: (): ToggleInjected => ({
      toggleDetails: (detailsOpen) => {
        if (detailsOpen) ctx.layout.closeDetails()
        else ctx.layout.openDetails()
      },
      toggleDetailsMaximized: () => { ctx.layout.toggleDetailsMaximized() },
    }),
  }, RightSidebarToggle))
}
