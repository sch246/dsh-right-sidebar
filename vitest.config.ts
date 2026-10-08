/** Mechanical public API checks; fixtures use only browser-local memory and explicit deferred decisions. */
export default { test: { environment: 'jsdom', include: ['tests/*.spec.ts'], maxWorkers: 1 } }
