/** Business renderer identities; native sidebar owns every layout and occurrence. */

/** Props passed to a feature-owned root renderer. */
export interface RightbarViewOwnerProps {
  /** Feature identity used to resolve business state, independent of native tab identity. */
  readonly instanceId: string
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Optional feature title, dispatched by the static business view id. */
    'rightbar.title': { kind: 'list'; scope: 'root'; owner: RightbarViewOwnerProps }
    /** Feature body; the native tab adapter selects its static business view id. */
    'rightbar.view': { kind: 'list'; scope: 'root'; owner: RightbarViewOwnerProps }
  }
}
