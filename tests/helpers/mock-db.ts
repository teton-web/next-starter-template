import { afterEach, beforeEach, mock, setSystemTime } from "bun:test"
import { authMockExports } from "./mock-auth"
import { capabilitiesMockExports } from "./mock-capabilities"

export const dbInsertValues = mock<(input?: unknown) => Promise<void>>(async () => undefined)
export const dbInsertOnConflictDoUpdate = mock<(input?: unknown) => Promise<void>>(async () => undefined)
export const dbInsertOnConflictDoNothing = mock<(input?: unknown) => Promise<void>>(async () => undefined)

function thenableInsert(pending: Promise<unknown>) {
  return Object.assign(pending, {
    returning: () => pending,
    onConflictDoUpdate: (opts?: unknown) => {
      dbInsertOnConflictDoUpdate(opts)
      return thenableInsert(pending)
    },
    onConflictDoNothing: (opts?: unknown) => {
      dbInsertOnConflictDoNothing(opts)
      return thenableInsert(pending)
    },
  })
}

function insertBuilder() {
  return {
    values(row: unknown) {
      return thenableInsert(Promise.resolve(dbInsertValues(row)))
    },
  }
}

export const dbInsert = mock(insertBuilder)
export const dbExecute = mock(async () => {
  throw new Error("use memory rate limit")
})

type TxFn = (tx: unknown) => unknown

function defaultTransaction(fn: TxFn) {
  return fn({ insert: dbInsert, execute: dbExecute })
}

let runTransaction: (fn: TxFn) => unknown = defaultTransaction

export function setDbTransaction(handler: (fn: TxFn) => unknown) {
  runTransaction = handler
}

export function resetSharedDbTransaction() {
  runTransaction = defaultTransaction
}

export function resetSharedDbInsert() {
  dbInsertValues.mockReset()
  dbInsertOnConflictDoUpdate.mockReset()
  dbInsertOnConflictDoNothing.mockReset()
  dbInsert.mockReset()
  dbInsert.mockImplementation(insertBuilder)
  dbInsertValues.mockImplementation(async () => undefined)
  dbInsertOnConflictDoUpdate.mockImplementation(async () => undefined)
  dbInsertOnConflictDoNothing.mockImplementation(async () => undefined)
}

export function resetSharedDbExecute() {
  dbExecute.mockReset()
  dbExecute.mockImplementation(async () => {
    throw new Error("use memory rate limit")
  })
}

export const mockedDb = {
  insert: dbInsert,
  execute: dbExecute,
  transaction: (fn: TxFn) => runTransaction(fn),
}

mock.module("server-only", () => ({}))

// Last mock.module("@/lib/db") wins process-wide; keep insert, transaction, and execute on one object.
mock.module("@/lib/db", () => ({
  db: mockedDb,
}))

// Last mock.module("@/lib/auth") and "@/lib/auth/capabilities" also win
// process-wide. Preload the full ESM surfaces so a later partial stub cannot
// drop isResendConfigured / sanitizeCapabilities on Linux.
mock.module("@/lib/auth", () => authMockExports())
mock.module("@/lib/auth/capabilities", () => capabilitiesMockExports())

// Provider clients must be injected or mocked in unit tests. Database and browser tests
// run in separate processes against an explicitly disposable installation.
const offline = mock(async () => { throw new Error("Unexpected external fetch in a unit test") })
let env: NodeJS.ProcessEnv
beforeEach(() => {
  env = { ...process.env }
  offline.mockClear()
  Object.assign(globalThis, { fetch: offline })
})

afterEach(() => {
  setSystemTime()
  resetSharedDbTransaction()
  resetSharedDbInsert()
  resetSharedDbExecute()
  for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key]
  Object.assign(process.env, env)
  if (offline.mock.calls.length) throw new Error("Unexpected external fetch in a unit test")
})
