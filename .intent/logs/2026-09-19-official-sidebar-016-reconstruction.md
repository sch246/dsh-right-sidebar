# Official sidebar reconstruction for Harness 0.1.6

The selected source baseline is Harness `ddefc45f` (`0.1.6-alpha.2`). The implementation is reconstructed from STATE and the 2026-09-14 decision to use the official sidebar. The historical source patch is not applied to this target.

The current runtime authority is `@deepseek-ai/dsh-client-ui-sidebar-right` with one DockKit tree and `ctx.sidebarRight`. This repository removes its Bundle and Client metadata, and setup refuses installation. The old source, patch and browser storage remain recovery evidence; no profile or service is changed by this revision.

Legacy layout import uses the Host Workspace registry to attribute Session records. Multiple candidates require an explicit selection. Each old `viewId` remains the tab kind; `{ instanceId: old.id, descriptor: old.restoreDescriptor }` retains the feature identity and opaque restoration data. Original storage is read-only and a committed workspace tree is not overwritten by a repeated import.

Host implementation and private browser verification remain separate from this installation-retirement change. This record does not claim activation or complete STATE acceptance.
