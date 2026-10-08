/** Retain one mounted editing subtree per Host workspace. */
import { useState } from 'react'
import type { HostObservable, InjectFace, PropsLocale, PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import type { PanelInjected, RightSidebarWorkspaceId, RightSidebarSessionId } from './contract'
import { RightSidebarPanel } from './RightSidebarPanel'

/** A retained workspace and its current selection generation's callbacks. */
export interface WorkspaceWorkbenchView {
  readonly workspaceId: RightSidebarWorkspaceId
  readonly face: PanelInjected
}

/** Root-owned workspace selection and explicit legacy import operations. */
export interface WorkspaceWorkbenchInjected {
  readonly hooks: {
    readonly workbenchViews: HostObservable<readonly WorkspaceWorkbenchView[]>
    readonly currentWorkspace: HostObservable<RightSidebarWorkspaceId | undefined>
  }
  listLegacyLayouts(workspaceId: RightSidebarWorkspaceId): readonly RightSidebarSessionId[]
  importLegacyLayout(workspaceId: RightSidebarWorkspaceId, sessionId: RightSidebarSessionId): void
}

type Props = PropsRenderSlots<'rightbar.view' | 'rightbar.title'> & PropsLocale<'right-sidebar'> & InjectFace<WorkspaceWorkbenchInjected>

/**
 * Render retained workspaces and a visible import choice without remounting on Session selection.
 * @param props - Root renderer, localized copy, registry selection and import callbacks.
 * @returns retained panels or an explicit unbound notice.
 */
export function WorkspaceWorkbench({ useWorkbenchViews, useCurrentWorkspace, listLegacyLayouts, importLegacyLayout, renderSlot, t }: Props) {
  const views = useWorkbenchViews(value => value)
  const current = useCurrentWorkspace(value => value)
  const [error, setError] = useState(false)
  const candidates = current === undefined ? [] : listLegacyLayouts(current)
  return <>
    {current === undefined && <div className="dsh-rightbar-state" role="status">{t('workspaceRequired')}</div>}
    {views.map(view => <div key={view.workspaceId} hidden={view.workspaceId !== current} className="dsh-rightbar-workspace-view" data-workspace-id={view.workspaceId}>
      {view.workspaceId === current && candidates.length > 0 && <details className="dsh-rightbar-import">
        <summary>{t('savedLayouts')}</summary>
        <p>{t('importEmptyWorkspace')}</p>
        {candidates.map(sessionId => <button key={sessionId} type="button" onClick={() => {
          try { importLegacyLayout(view.workspaceId, sessionId); setError(false) } catch { setError(true) }
        }}>{t('importLayout', { sessionId })}</button>)}
        {error && <div role="alert">{t('importFailed')}</div>}
      </details>}
      <RightSidebarPanel face={view.face} renderSlot={renderSlot} t={t} />
    </div>)}
  </>
}
