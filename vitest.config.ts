/** Source-plane public API checks; registry fixtures use explicit baseline and cancellation signals. */
import { resolve } from 'node:path'

const checkout = process.env.DSH_CHECKOUT
if (checkout === undefined) throw new Error('Set DSH_CHECKOUT to the selected Harness source for tests')

export default {
  resolve: { alias: {
    '@deepseek-ai/dsh-client-store': resolve(checkout, 'packages/client/store/src/index.ts'),
    '@deepseek-ai/dsh-client-ui-slots': resolve(checkout, 'packages/client/ui-slots/src/index.ts'),
    '@deepseek-ai/dsh-client-ui-renderer/client': resolve(checkout, 'packages/client/ui-renderer/src/client/registry.ts'),
    '@deepseek-ai/dsh-client-ui-sidebar-right/client': resolve(checkout, 'packages/client/ui-sidebar-right/src/client/tab-registry.ts'),
  } },
  test: { environment: 'jsdom', include: ['tests/*.spec.ts'], maxWorkers: 1 },
}
