import assert from 'node:assert/strict'
import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { classifyMutation } from '../support/mutationResult'

type Selection = { file: string; name: string; timeoutMs: number }
type Mutation = { id: string; file: string; test: string; edits: { before: string; after: string }[]; failure: string; regression: string; originalSha256: string; preparedMutatedSha256: string }
const tests: Record<string, Selection> = {
  "Nimport": {
    "file": "test/e2e/workbookService.ts",
    "name": "native workbook Browse import shows serialized and quantity-only assignments through the authenticated service",
    "timeoutMs": 180000
  },
  "Ncloseout": {
    "file": "test/e2e/workbookService.ts",
    "name": "native imported inventory closes out with handover actions current toolbox media and reopened authenticated report",
    "timeoutMs": 180000
  },
  "Nexport": {
    "file": "test/e2e/workbookService.ts",
    "name": "native project export preserves original media dated append and a separate blank template through authenticated HTTP",
    "timeoutMs": 180000
  },
  "Nauth": {
    "file": "test/e2e/workbookService.ts",
    "name": "native workbook and handover operations enforce each expired main session and independent service identity rejection",
    "timeoutMs": 360000
  },
  "Nreconcile": {
    "file": "test/e2e/workbookService.ts",
    "name": "native handover filled-in workbook import only annotates the selected project and preserves foreign unknown and manual inventory",
    "timeoutMs": 180000
  },
  "Nfs": {
    "file": "test/e2e/workbookService.ts",
    "name": "native handover report export exposes a real filesystem failure and retries into a reopened workbook without changing saved state",
    "timeoutMs": 180000
  },
  "Nretry": {
    "file": "test/e2e/workbookService.ts",
    "name": "native handover closeout rolls back a late transaction failure retains form choices and retries identical input before report export",
    "timeoutMs": 300000
  },
  "Hrollback": {
    "file": "test/integration/workbookService.ts",
    "name": "workbook HTTP import rolls back earlier project stock assignment and transfer changes after a real failure and retries identical bytes",
    "timeoutMs": 90000
  },
  "Hdecoder": {
    "file": "test/integration/workbookService.ts",
    "name": "workbook HTTP import reports a genuine unreadable decoder failure as a safe input error without changing saved inventory",
    "timeoutMs": 60000
  },
  "Hmismatch": {
    "file": "test/integration/workbookService.ts",
    "name": "workbook HTTP import rejects a different selected project as a safe conflict without changing saved inventory",
    "timeoutMs": 60000
  },
  "Hauth": {
    "file": "test/integration/workbookService.ts",
    "name": "workbook and handover HTTP operations independently deny unverified identities before reading request bodies",
    "timeoutMs": 120000
  },
  "Henvelope": {
    "file": "test/integration/workbookService.ts",
    "name": "handover workbook HTTP enforces its one MiB JSON envelope and recovers with unchanged saved inventory",
    "timeoutMs": 120000
  },
  "Hbytes": {
    "file": "test/integration/workbookService.ts",
    "name": "workbook HTTP rejects decoded import bytes above sixty four MiB below the JSON limit and recovers with a readable no-layout workbook",
    "timeoutMs": 180000
  }
}
const acceptedTestHashes: Record<string, string> = {
  "test/e2e/workbookService.ts": "aaccc994d06d8f3cad13b660eca9bb36a7b62eba3edff83a716355cf16641a48",
  "test/integration/workbookService.ts": "b8d5f310d09c5a1f457ad817d62dde0d63cc670cf1827e4e0a76dcb3ba00d7e6"
}
const coverageLimitations = [
  "Generated workbook output above 64 MiB is not exercised.",
  "Import/project JSON request envelopes above 96 MiB are not exercised.",
  "Existing append workbook input above 64 MiB is not exercised.",
  "Main rejection of malformed/mismatched service WorkbookFile replies is not exercised.",
  "OS EBUSY fresh-file fallback is not exercised."
]
const declaredMutations: Mutation[] =
[
  {
    "id": "main-import-session-bypassed",
    "file": "src/main/ipc/dataHandlers.ts",
    "test": "Nauth",
    "edits": [
      {
        "before": "const accessToken = await sessions.requireSession(event)",
        "after": "const accessToken = channel === IPC_CHANNELS.excelImportProject ? '' : await sessions.requireSession(event)"
      }
    ],
    "failure": "excel.importProject must reject at the intended expired main session boundary with the exact public error",
    "regression": "Only new import IPC bypasses main verification; unrelated sign-in/catalogue setup stays protected.",
    "originalSha256": "0bc229558160dbf88ecda4492f9c0fcbbe0643700c6eef7c039aad2c0ac32ba2",
    "preparedMutatedSha256": "b76e5ec83d118a36d60cf903c90f1a435fec124e855882aeea43a2d4a9adc152"
  },
  {
    "id": "service-import-trusts-any-bearer",
    "file": "src/service/server.ts",
    "test": "Hauth",
    "edits": [
      {
        "before": "if (!entryActor)",
        "after": "if (operation.kind === 'workbooks.import' ? !token : !entryActor)"
      }
    ],
    "failure": "workbook and handover service must reject unverified identities: invalid",
    "regression": "Only new import accepts an invalid bearer without verification; real seed routes remain authenticated.",
    "originalSha256": "c36bfdec2b18dd0587e2256a46cb9291ca4bb6d53ca6d2f2cdf0e4e1b81f858f",
    "preparedMutatedSha256": "be34434f83fd65b4fe13e53bc35afe7e88f4327771e2921c65cba4ecf8736d2d"
  },
  {
    "id": "import-execution-omitted",
    "file": "src/service/workbookOperations.ts",
    "test": "Nimport",
    "edits": [
      {
        "before": "return await importAndReconcile(db, input.fileName, input.expectedProjectId, input.reconcileOnly, Buffer.from(input.dataBase64, 'base64'))",
        "after": "return null"
      }
    ],
    "failure": "a successful workbook import must show the reconciled project",
    "regression": "Import returns readable-no-layout result without executing actual reconciliation.",
    "originalSha256": "912f4d2b68f075081aee691eba81b75e0aa010537f889260a6dfaff7c653c9e1",
    "preparedMutatedSha256": "65527680e6eb4f4bd5f09aa0a52084150ee99ebbd49e1e711bc5c3f41eaa4800"
  },
  {
    "id": "main-selected-project-option-lost",
    "file": "src/main/ipc/dataHandlers.ts",
    "test": "Nreconcile",
    "edits": [
      {
        "before": "{ ...readWorkbookFile(filePath), expectedProjectId, reconcileOnly }",
        "after": "{ ...readWorkbookFile(filePath), expectedProjectId: undefined, reconcileOnly }"
      }
    ],
    "failure": "the real native import must send reconcile-only options and expose the independently specified literal summary",
    "regression": "Native handover import drops its positive selected-project constraint on the wire.",
    "originalSha256": "0bc229558160dbf88ecda4492f9c0fcbbe0643700c6eef7c039aad2c0ac32ba2",
    "preparedMutatedSha256": "c668f7c912b3c2e17d2920db9c25d297de22d39e4a04a84493275f6144956b5c"
  },
  {
    "id": "main-reconcile-only-option-lost",
    "file": "src/main/ipc/dataHandlers.ts",
    "test": "Nreconcile",
    "edits": [
      {
        "before": "{ ...readWorkbookFile(filePath), expectedProjectId, reconcileOnly }",
        "after": "{ ...readWorkbookFile(filePath), expectedProjectId, reconcileOnly: false }"
      }
    ],
    "failure": "Needs your attention: 3",
    "regression": "Native handover import mistakenly enables structural reconciliation; expected three safety warnings disappear.",
    "originalSha256": "0bc229558160dbf88ecda4492f9c0fcbbe0643700c6eef7c039aad2c0ac32ba2",
    "preparedMutatedSha256": "3a8c701fa5f5413656c5937865fe890ef7efe39dc34218cc6cae57eefc924290"
  },
  {
    "id": "reconcile-only-foreign-unit-accepted",
    "file": "src/main/excel/importAndReconcile.ts",
    "test": "Nreconcile",
    "edits": [
      {
        "before": "if (existing.assignedProjectId !== projectId) {",
        "after": "if (false && existing.assignedProjectId !== projectId) {"
      }
    ],
    "failure": "Units updated (audit / remarks): 1",
    "regression": "Reconcile-only wrongly annotates a foreign project unit; literal one-update summary must fail.",
    "originalSha256": "996c741833eda18af3ad759fea88dc4167d3177d98d18cb5acd6e0daec686ebe",
    "preparedMutatedSha256": "aa188c882e0aaa467ed648cc274a1c478b9846e92c072454c9547ffbdfcdd0b1"
  },
  {
    "id": "selected-project-guard-removed",
    "file": "src/main/excel/importAndReconcile.ts",
    "test": "Hmismatch",
    "edits": [
      {
        "before": "if (expectedProjectId != null && projectId !== expectedProjectId) {",
        "after": "if (false && expectedProjectId != null && projectId !== expectedProjectId) {"
      }
    ],
    "failure": "a mismatched workbook must roll back its newly resolved project and preserve all public inventory and transfer state",
    "regression": "Different resolved workbook project is accepted and leaves public state/orphan changes before409 criterion.",
    "originalSha256": "996c741833eda18af3ad759fea88dc4167d3177d98d18cb5acd6e0daec686ebe",
    "preparedMutatedSha256": "644fe6fe2807f20d5060aba6b911ef967b3389c6bad6e0075cbd76ec01781770"
  },
  {
    "id": "decoder-error-loses-input-classification",
    "file": "src/service/workbookOperations.ts",
    "test": "Hdecoder",
    "edits": [
      {
        "before": "if (error instanceof WorkbookReadError) throw new RequestError(error.message)",
        "after": "if (false && error instanceof WorkbookReadError) throw new RequestError(error.message)"
      }
    ],
    "failure": "unreadable workbook decoder failures must return a safe HTTP input error",
    "regression": "Real decoder error escapes as503 instead of scoped400.",
    "originalSha256": "912f4d2b68f075081aee691eba81b75e0aa010537f889260a6dfaff7c653c9e1",
    "preparedMutatedSha256": "5e621d0c9c3dba376706af27d7d3498cdd0a2c8cd94afe1b66bcd77012b9685a"
  },
  {
    "id": "project-mismatch-loses-conflict-classification",
    "file": "src/service/workbookOperations.ts",
    "test": "Hmismatch",
    "edits": [
      {
        "before": "if (error instanceof WorkbookProjectMismatchError) {",
        "after": "if (false && error instanceof WorkbookProjectMismatchError) {"
      }
    ],
    "failure": "a workbook for a different selected project must return a safe HTTP conflict",
    "regression": "Real mismatch still rolls back but is503 instead of scoped409.",
    "originalSha256": "912f4d2b68f075081aee691eba81b75e0aa010537f889260a6dfaff7c653c9e1",
    "preparedMutatedSha256": "ccd53582069edc80cc915a56a46cce99403f6edc8fa4c8cdf827a47c5f7537bf"
  },
  {
    "id": "database-error-misclassified-as-decoder",
    "file": "src/service/workbookOperations.ts",
    "test": "Hrollback",
    "edits": [
      {
        "before": "if (error instanceof WorkbookReadError) throw new RequestError(error.message)",
        "after": "if (error instanceof Error) throw new RequestError(error.message)"
      }
    ],
    "failure": "a real mid-import database failure must remain an unsuccessful HTTP request",
    "regression": "Overbroad parser catch swallows real SQL failure into400 rather than503.",
    "originalSha256": "912f4d2b68f075081aee691eba81b75e0aa010537f889260a6dfaff7c653c9e1",
    "preparedMutatedSha256": "171b562e90c9b74a30b3c3c1bad79ee6150996881d632170cbf426b2be5b4907"
  },
  {
    "id": "import-transaction-removed",
    "file": "src/main/excel/importAndReconcile.ts",
    "test": "Hrollback",
    "edits": [
      {
        "before": "await db.transaction(async (tx) => {",
        "after": "await (async (tx: DatabaseAdapter) => {"
      },
      {
        "before": "      await syncInitialStock(tx, itemId)\n    }\n  })",
        "after": "      await syncInitialStock(tx, itemId)\n    }\n  })(db)"
      }
    ],
    "failure": "failed imports must roll back all project item unit stock assignment and transfer changes",
    "regression": "Real mid-import failure leaves earlier autocommitted project/item/unit/assignment/transfer writes.",
    "originalSha256": "996c741833eda18af3ad759fea88dc4167d3177d98d18cb5acd6e0daec686ebe",
    "preparedMutatedSha256": "015c2ac673687e36f330cc658a344b5b4048e1bf7c2542e3bf75b9a6cb65abe2"
  },
  {
    "id": "import-serialized-assignment-omitted",
    "file": "src/main/excel/importAndReconcile.ts",
    "test": "Nimport",
    "edits": [
      {
        "before": "[itemId, importedUnit.serialId, projectId, importedUnit.auditDate, importedUnit.remarks]",
        "after": "[itemId, importedUnit.serialId, null, importedUnit.auditDate, importedUnit.remarks]"
      }
    ],
    "failure": "every imported unit must be assigned to the reconciled project",
    "regression": "New real serialized unit is persisted without its selected project assignment.",
    "originalSha256": "996c741833eda18af3ad759fea88dc4167d3177d98d18cb5acd6e0daec686ebe",
    "preparedMutatedSha256": "4ab4d2b1f3842c34fd79cbf2fe38bd502ecf6561e62c6891a1d0a6fac1831647"
  },
  {
    "id": "import-stock-sync-wrong",
    "file": "src/main/excel/importAndReconcile.ts",
    "test": "Nimport",
    "edits": [
      {
        "before": "[count, itemId]",
        "after": "[0, itemId]"
      }
    ],
    "failure": "workbook reconciliation must preserve actual stock counts",
    "regression": "Physical serialized/manual units are inserted but stock incorrectly reports zero.",
    "originalSha256": "996c741833eda18af3ad759fea88dc4167d3177d98d18cb5acd6e0daec686ebe",
    "preparedMutatedSha256": "00887c0993ca155a243ab31b524e9bc3b3f059628bb669bff1a9499e7da0192f"
  },
  {
    "id": "closeout-transaction-removed",
    "file": "src/main/db/repositories/handovers.ts",
    "test": "Nretry",
    "edits": [
      {
        "before": "const handoverId = await db.transaction(async (tx) => {",
        "after": "const handoverId = await (async (tx: DatabaseAdapter) => {"
      },
      {
        "before": "    return id\n  })",
        "after": "    return id\n  })(db)"
      }
    ],
    "failure": "the failed late closeout must roll back every public header item stock assignment metadata transfer and project change",
    "regression": "Qualified late project-completion fault leaves earlier closeout consequences committed.",
    "originalSha256": "81f9ef9e2cc86790567987b002b3fa4b3ca41850c7fd2d4476d07578b569e099",
    "preparedMutatedSha256": "247fc8069db9db0b0cb7effeac4343658c2bcc9ed4d2d09f38eee47b77bf7fcb"
  },
  {
    "id": "closeout-return-status-wrong",
    "file": "src/main/db/repositories/handovers.ts",
    "test": "Ncloseout",
    "edits": [
      {
        "before": "SET assigned_project_id = NULL, status = 'Available', serial_id = ?",
        "after": "SET assigned_project_id = NULL, status = 'In Use', serial_id = ?"
      }
    ],
    "failure": "public unit reads must retain exact return transfer retirement manual identity and metadata outcomes",
    "regression": "Returned serialized/manual units stay In Use instead of Available.",
    "originalSha256": "81f9ef9e2cc86790567987b002b3fa4b3ca41850c7fd2d4476d07578b569e099",
    "preparedMutatedSha256": "4631bcc79721caae69122e2da16765060e4c6e3937d2e0e7ada843268b4938c8"
  },
  {
    "id": "closeout-retirement-lost",
    "file": "src/main/db/repositories/handovers.ts",
    "test": "Ncloseout",
    "edits": [
      {
        "before": "SET assigned_project_id = NULL, status = 'Retired-Damaged',",
        "after": "SET assigned_project_id = NULL, status = 'Available',"
      }
    ],
    "failure": "public unit reads must retain exact return transfer retirement manual identity and metadata outcomes",
    "regression": "Retirement is changed into available stock despite the recorded retire action.",
    "originalSha256": "81f9ef9e2cc86790567987b002b3fa4b3ca41850c7fd2d4476d07578b569e099",
    "preparedMutatedSha256": "7892568131619aa33005063a42256ea02748b98a0d9cb70943c4f75256a71e22"
  },
  {
    "id": "closeout-transfer-destination-wrong",
    "file": "src/main/db/repositories/handovers.ts",
    "test": "Ncloseout",
    "edits": [
      {
        "before": "[item.transferProjectId, serialId, remarks, auditDate, item.itemUnitId]",
        "after": "[input.projectId, serialId, remarks, auditDate, item.itemUnitId]"
      }
    ],
    "failure": "public unit reads must retain exact return transfer retirement manual identity and metadata outcomes",
    "regression": "Transferred unit remains on the closing source instead of the chosen destination.",
    "originalSha256": "81f9ef9e2cc86790567987b002b3fa4b3ca41850c7fd2d4476d07578b569e099",
    "preparedMutatedSha256": "966d829da43c3b59088f22fd5e2ed716f23a0a74738cf6c5e5e94dd24224a7f9"
  },
  {
    "id": "closeout-transfer-history-attribution-wrong",
    "file": "src/main/db/repositories/handovers.ts",
    "test": "Ncloseout",
    "edits": [
      {
        "before": "            input.handedOverBy,\n            input.receivedBy,\n            'Handover transfer'",
        "after": "            input.receivedBy,\n            input.receivedBy,\n            'Handover transfer'"
      }
    ],
    "failure": "transferredBy: 'QA receiver'",
    "regression": "Real public transfer record attributes the movement to the receiver instead of the literal sender.",
    "originalSha256": "81f9ef9e2cc86790567987b002b3fa4b3ca41850c7fd2d4476d07578b569e099",
    "preparedMutatedSha256": "1286d5ff5ba0a464798ed49ad10168a445bdf61851c74efb1ad300d6b60d1e41"
  },
  {
    "id": "closeout-project-not-completed",
    "file": "src/main/db/repositories/handovers.ts",
    "test": "Ncloseout",
    "edits": [
      {
        "before": "await tx.query(`UPDATE projects SET status = 'completed' WHERE id = ?`, [input.projectId])",
        "after": "await tx.query(`UPDATE projects SET status = 'active' WHERE id = ?`, [input.projectId])"
      }
    ],
    "failure": "status: 'active'",
    "regression": "Successful closeout leaves the source active; literal public completed-project expectation must fail.",
    "originalSha256": "81f9ef9e2cc86790567987b002b3fa4b3ca41850c7fd2d4476d07578b569e099",
    "preparedMutatedSha256": "c023ff081b4c6b84cbe6d996d0ef99e1a2768d1fbef37a55ba7c966d9f9bb6a8"
  },
  {
    "id": "project-export-file-write-omitted",
    "file": "src/main/ipc/dataHandlers.ts",
    "test": "Nexport",
    "edits": [
      {
        "before": "        writeFileSync(target, bytes)",
        "after": "        void bytes"
      }
    ],
    "failure": "a successful filled export must write a real file under fixed Documents",
    "regression": "Service returns actual workbook but main reports a path without writing the owned file.",
    "originalSha256": "0bc229558160dbf88ecda4492f9c0fcbbe0643700c6eef7c039aad2c0ac32ba2",
    "preparedMutatedSha256": "f14889f0e421708a9cca4595f43eb7aa80e62465583a2ede928fdd6d68ec57ba"
  },
  {
    "id": "workbook-private-original-photo-read-omitted",
    "file": "src/service/workbookOperations.ts",
    "test": "Nexport",
    "edits": [
      {
        "before": "const data = await photos.read(reference)",
        "after": "const data = null"
      }
    ],
    "failure": "each dated evidence sheet must contain the actual unit-cover image",
    "regression": "Export succeeds while omitting actual original private-photo bytes from reopened evidence sheet.",
    "originalSha256": "912f4d2b68f075081aee691eba81b75e0aa010537f889260a6dfaff7c653c9e1",
    "preparedMutatedSha256": "6495c009b53842823784af261925c06d99321d79365c5f6c98bc917158da6075"
  },
  {
    "id": "project-existing-append-lost",
    "file": "src/service/workbookOperations.ts",
    "test": "Nexport",
    "edits": [
      {
        "before": "saved, items, units, photoLog, existing, input.blank",
        "after": "saved, items, units, photoLog, undefined, input.blank"
      }
    ],
    "failure": "actual re-export must retain the test-owned sheet from the existing workbook",
    "regression": "Re-export discards the real earlier workbook/sentinel rather than appending history.",
    "originalSha256": "912f4d2b68f075081aee691eba81b75e0aa010537f889260a6dfaff7c653c9e1",
    "preparedMutatedSha256": "142949ce667f5c388204f259ea006ec943e72ea7e76781ec61454149d60ac102"
  },
  {
    "id": "project-blank-template-populated",
    "file": "src/service/workbookOperations.ts",
    "test": "Nexport",
    "edits": [
      {
        "before": "saved, items, units, photoLog, existing, input.blank",
        "after": "saved, items, units, photoLog, existing, false"
      }
    ],
    "failure": "blank template must contain only its current item sheet and marker, with no populated history",
    "regression": "Blank export mistakenly contains populated data/media.",
    "originalSha256": "912f4d2b68f075081aee691eba81b75e0aa010537f889260a6dfaff7c653c9e1",
    "preparedMutatedSha256": "2348ded6703cc2cae54facaf195ccfcba427e35d9ff3f1b7ffd25075e0f4b92a"
  },
  {
    "id": "handover-write-failure-reported-success",
    "file": "src/main/ipc/dataHandlers.ts",
    "test": "Nfs",
    "edits": [
      {
        "before": "        if ((err as NodeJS.ErrnoException).code !== 'EBUSY') throw err\n        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')\n        const altPath = join(dir, handoverExportFileName(handover)",
        "after": "        if ((err as NodeJS.ErrnoException).code !== 'EBUSY') return { filePath }\n        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')\n        const altPath = join(dir, handoverExportFileName(handover)"
      }
    ],
    "failure": "a real handover workbook write failure must not report successful export",
    "regression": "Real EISDIR write failure produces a fictional successful path/toast.",
    "originalSha256": "0bc229558160dbf88ecda4492f9c0fcbbe0643700c6eef7c039aad2c0ac32ba2",
    "preparedMutatedSha256": "6dc0ef54ad10afac9477f71065351fe4654928b4cd88c2df6ba09e6f41143369"
  },
  {
    "id": "closeout-failure-shows-success-toast",
    "file": "src/renderer/src/pages/HandoverFlowPage.tsx",
    "test": "Nretry",
    "edits": [
      {
        "before": "toast.error('Handover not completed', { description: friendly })",
        "after": "toast.success('Handover recorded', { description: friendly })"
      }
    ],
    "failure": "a late failed closeout must not report a recorded handover",
    "regression": "Actual late503/rollback is presented to the user as a recorded handover.",
    "originalSha256": "8576c8a07b6f6a78be82669acb54b0f6d87368854e02be4412888f3c2e0b3077",
    "preparedMutatedSha256": "5c5ab56a4ad8bbcdb58b4ca2f94c5065eecafed7e01cd55a1976f71855335f9e"
  },
  {
    "id": "handover-export-envelope-bound-removed",
    "file": "src/service/workbookOperations.ts",
    "test": "Henvelope",
    "edits": [
      {
        "before": "const input = await readJson(request, 1024 * 1024)",
        "after": "const input = await readJson(request, 2 * 1024 * 1024)"
      }
    ],
    "failure": "oversized valid handover export JSON must return an observable HTTP 413 response",
    "regression": "Valid JSON one byte above1MiB is accepted by doubling this route limit.",
    "originalSha256": "912f4d2b68f075081aee691eba81b75e0aa010537f889260a6dfaff7c653c9e1",
    "preparedMutatedSha256": "c239e63f01e9fa8f5e23142e65af18ae91a9e54151fc77a9d2d1263cfe1f6e92"
  },
  {
    "id": "import-raw-byte-bound-raised",
    "file": "src/service/workbookRequest.ts",
    "test": "Hbytes",
    "edits": [
      {
        "before": "const bytes = Buffer.from(value.dataBase64, 'base64')\n  if (!bytes.length || bytes.length > MAX_WORKBOOK_BYTES)",
        "after": "const bytes = Buffer.from(value.dataBase64, 'base64')\n  if (!bytes.length || bytes.length > MAX_WORKBOOK_BYTES + 1)"
      }
    ],
    "failure": "decoded workbook bytes above the independent64MiB limit must return an observable HTTP 413 response",
    "regression": "64MiB+1 original bytes bypass the raw bound while JSON remains below96MiB; no claim filler is readable.",
    "originalSha256": "8884947b3c3801cbb54771fa7860e5807aa9683c02ab5aa6d1fb4725aef18ef3",
    "preparedMutatedSha256": "4a7dde4dfe0902bc1fa838b8da0cad98743bdf229c5fd6f31754f01cb7965460"
  },
  {
    "id": "desktop-sends-privileged-header-shape",
    "file": "src/main/service/inventoryClient.ts",
    "test": "Nimport",
    "edits": [
      {
        "before": "headers: { Authorization: `Bearer ${accessToken}`,",
        "after": "headers: { apikey: 'synthetic-not-a-credential', Authorization: `Bearer ${accessToken}`,"
      }
    ],
    "failure": "workbook requests must not forward privileged desktop configuration",
    "regression": "Desktop crosses service boundary with a forbidden privileged-header shape; synthetic value sends no private key.",
    "originalSha256": "ee692434b8e981bcb1d7088af2473cc8749fcc210ad926069f2f373b1ba718bf",
    "preparedMutatedSha256": "0c4a03ec11e3a9f2c34976f4caaf8c0ed393805a0e8152525f42c3556898be88"
  }
]

// Composition runs can qualify only the changed wiring, with a fresh explicit
// source map and unchanged accepted public tests. Unknown selections fail closed.
const selectionIds = process.env.DIGINEXT_WORKBOOK_MUTATION_SELECT?.split(',')
if (selectionIds && (new Set(selectionIds).size !== selectionIds.length || selectionIds.some((id) => !declaredMutations.some((m) => m.id === id)))) throw new Error('Unknown or repeated workbook mutation selection.')
const mutations = selectionIds ? declaredMutations.filter((m) => selectionIds.includes(m.id)) : declaredMutations

// This entry point never edits the immutable export. Mutations live only in
// exact-input temporary copies. The accepted public tests are never rewritten.
type Identity = ReturnType<typeof sourceIdentity>
type Counts = { tests: number; pass: number; fail: number; cancelled: number; skipped: number }
type LeaseEvidence = { acquiredAtMs: number; command: string; args: string[]; status: number | null; signal: string | null; error: string | null; durationMs: number; fixturesBefore: Record<string, string>; fixturesAfter: Record<string, string>; newRuntimeDirectories: string[]; cleanupVerified: boolean }
type Child = { command: string; args: string[]; actualCommand: string; actualArgs: string[]; cwd: string; status: number | null; signal: string | null; error: string | null; durationMs: number; leaseWaitMs: number; leaseEvidence: LeaseEvidence; leaseEvidenceFile: string; leaseEvidenceSha256: string; log: string; logSha256: string; counts: Counts }
type Outcome = 'killed' | 'survived' | 'timed-out' | 'invalid' | 'uncovered' | 'equivalent'
type Result = { id: string; outcome: Outcome; reason: string; selection: Selection; failureCriterion: string; originalSha256: string; mutatedSha256: string; originalInputTreeSha256: string; mutatedInputs: Identity; afterInputs: Identity; sourceUnchangedAfterTest: boolean; child: Child }
const hash = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')
const required = (name: string): string => { const value = process.env[name]; if (!value || !isAbsolute(value)) throw new Error(`${name} must be an explicit absolute path.`); return value }
const root = process.cwd()
const config = required('DIGINEXT_TEST_CONFIG')
const fixtures = required('DIGINEXT_TEST_FIXTURE_DIRECTORY')
const approvedRoot = dirname(config)
const freezePath = required('DIGINEXT_WORKBOOK_FREEZE')
const freeze = JSON.parse(readFileSync(freezePath, 'utf8')) as { baseline: string; tree: string; export: string; inputTreeSha256: string; inputCount: number; inputMap: string; sourceRoot?: string; purpose?: string }
const sourceRoot = freeze.sourceRoot ?? approvedRoot
assert.ok(isAbsolute(sourceRoot))
assert.notEqual(realpathSync(root), realpathSync(sourceRoot), 'Execute from a frozen export, separate from its source checkout.')
assert.equal(realpathSync(root), realpathSync(freeze.export), 'Run only from the explicitly released immutable export.')
assert.notEqual(realpathSync(root), realpathSync(approvedRoot), 'The working checkout is never a mutation workspace.')
if (process.platform === 'linux' && (!process.env.DISPLAY || process.env.DISPLAY === ':0')) throw new Error('Use an owned isolated Xvfb display; never the parked inspection display.')
assert.ok(isAbsolute(freeze.inputMap))
const suppliedMapBytes = readFileSync(freeze.inputMap)
const suppliedMapSha256 = process.env.DIGINEXT_WORKBOOK_INPUT_MAP_SHA256
assert.match(suppliedMapSha256 ?? '', /^[a-f0-9]{64}$/, 'Pin the supplied complete input-map hash from the explicit release.')
assert.equal(hash(suppliedMapBytes), suppliedMapSha256)
const suppliedMap = JSON.parse(suppliedMapBytes.toString('utf8')) as { inputTreeSha256: string; inputs: Record<string, string> }
const testedInputs = sourceIdentity()
assert.equal(testedInputs.inputTreeSha256, freeze.inputTreeSha256)
assert.equal(suppliedMap.inputTreeSha256, freeze.inputTreeSha256)
assert.equal(Object.keys(testedInputs.inputs).length, freeze.inputCount)
assert.deepEqual(testedInputs.inputs, suppliedMap.inputs)
for (const [file, digest] of Object.entries(acceptedTestHashes)) assert.equal(testedInputs.inputs[file], digest, 'Accepted native/HTTP tests must stay byte-fixed.')
const assertFrozen = (): void => {
  assert.deepEqual(sourceIdentity().inputs, testedInputs.inputs, 'Immutable exported source changed during QA.')
  for (const [file, digest] of Object.entries(testedInputs.inputs)) assert.equal(hash(readFileSync(join(sourceRoot, file))), digest, `Source frozen input changed: ${file}`)
  assert.equal(hash(readFileSync(freeze.inputMap)), suppliedMapSha256)
}
assertFrozen()
// Full input identity is checked before the approved disposable-target guard,
// and the guard runs before any DB/Auth/provider fixture or mutant child.
loadTestEnvironment()
const outputDirectory = dirname(fixtures)
const output = process.env.DIGINEXT_WORKBOOK_MUTATION_REPORT ?? join(outputDirectory, `workbook-mutations-${freeze.tree}-${freeze.inputTreeSha256}.json`)
assert.ok(isAbsolute(output) && output.startsWith(outputDirectory + '/'), 'Write evidence only under the owned ignored testing output.')
assert.equal(existsSync(output), false, 'Never replay or overwrite an existing mutation report.')
mkdirSync(dirname(output), { recursive: true })
const prefix = output.replace(/\.json$/, '')
const environment = { ...process.env, DIGINEXT_TEST_CONFIG: config, DIGINEXT_TEST_FIXTURE_DIRECTORY: fixtures }
const sharedLock = join(approvedRoot, 'output/testing/coordination/live-heavy.lock')
assert.equal(sharedLock, '/home/shehanp12/Projects/test/diginext/output/testing/coordination/live-heavy.lock')
assert.ok(existsSync(sharedLock), 'The shared lease must be provisioned by the coordinator.')
const assertClean = (child: Child): void => {
  assert.equal(child.leaseEvidence.cleanupVerified, true, 'Owned child cleanup was not verified while its exclusive lease was held; stop without sweeping fixtures.')
}
const counts = (text: string): Counts => {
  const read = (name: string): number => Number(new RegExp(`^(?:ℹ |# )${name}\\s+(\\d+)`, 'm').exec(text)?.[1] ?? -1)
  return { tests: read('tests'), pass: read('pass'), fail: read('fail'), cancelled: read('cancelled'), skipped: read('skipped') }
}
const report = { command: 'npm run test:mutation:workbooks', ...freeze, testedInputs, suppliedInputMapSha256: suppliedMapSha256,
  coverageLimitations, exclusions: ['Historical evidence correctness belongs to Ticket13; original current-photo checks do not qualify snapshots.', 'No other tickets,57/59 reruns, production targets or parked-app automation.'],
  selectedIds: selectionIds ?? null, declaredCount: declaredMutations.length,
  planned: mutations.map(mutation => ({ ...mutation, selection: tests[mutation.test] })),
  baseline: 'not-run', baselines: [] as Child[], outcomes: [] as Result[], completed: false,
  stopReason: null as string | null, startedAt: new Date().toISOString(), finishedAt: null as string | null,
  sharedLock, leasePolicy: 'One flock per heavy test child; timeout starts only inside lock; parent/copy/hash are unlocked. Cleanup evidence is captured before unlocking, so another worktree cannot create a false leak.', cleanupVerified: false,
  afterInputs: null as Identity | null, sourceUnchangedBeforeAndAfter: false,
  declaredMutantTotals: {} as Record<string, number>, notRun: mutations.length,
  equivalencePolicy: 'No equivalence exclusions are assumed. Any proposed equivalent requires a separate explicit review. Coverage limitations are not equivalents or declared mutant outcomes.' }
const save = (): void => {
  report.declaredMutantTotals = Object.fromEntries(['killed', 'survived', 'timed-out', 'invalid', 'uncovered', 'equivalent'].map(kind => [kind, report.outcomes.filter(result => result.outcome === kind).length]))
  report.notRun = mutations.length - report.outcomes.length
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 })
}
// The small external wrapper holds flock until the actual accepted test child
// (including its own builds/setup/finally cleanup) and cleanup observation finish.
// No outer timeout charges time spent waiting for another worktree's lease.
const leasedCommand = String.raw`
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const input=JSON.parse(process.argv[1]),acquiredAtMs=Date.now();
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const fixtures=()=>Object.fromEntries((fs.existsSync(input.fixtures)?fs.readdirSync(input.fixtures):[]).sort().map(name=>[name,hash(fs.readFileSync(path.join(input.fixtures,name)))]));
const runtimes=()=>fs.readdirSync(input.tmp).filter(name=>name.startsWith('diginext-desktop-')).sort();
const fixturesBefore=fixtures(),runtimeBefore=runtimes(),started=Date.now();
const result=spawnSync(input.command,input.args,{cwd:process.cwd(),env:process.env,encoding:'utf8',timeout:input.timeout,maxBuffer:3*1024*1024});
const fixturesAfter=fixtures(),newRuntimeDirectories=runtimes().filter(name=>!runtimeBefore.includes(name));
const evidence={acquiredAtMs,command:input.command,args:input.args,status:result.status,signal:result.signal,error:result.error?.code??null,durationMs:Date.now()-started,fixturesBefore,fixturesAfter,newRuntimeDirectories,cleanupVerified:JSON.stringify(fixturesAfter)===JSON.stringify(fixturesBefore)&&newRuntimeDirectories.length===0};
fs.writeFileSync(input.evidence,JSON.stringify(evidence,null,2)+'\n',{mode:0o600});
process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
process.exitCode=result.status??1;
`
const execute = (cwd: string, args: string[], tag: string, timeout: number): { child: Child; result: SpawnSyncReturns<string>; text: string } => {
  console.log(`WAIT lease: ${tag}`)
  const queuedAt = Date.now()
  const evidencePath = `${prefix}-${tag}-lease.json`
  assert.equal(existsSync(evidencePath), false)
  const flockArgs = ['-x', sharedLock, process.execPath, '-e', leasedCommand, JSON.stringify({ command: process.execPath, args, timeout, fixtures, tmp: tmpdir(), evidence: evidencePath })]
  const result = spawnSync('flock', flockArgs, { cwd, env: environment, encoding: 'utf8', maxBuffer: 3 * 1024 * 1024 })
  const text = `${result.stdout ?? ''}${result.stderr ?? ''}`
  const log = `${prefix}-${tag}.log`
  writeFileSync(log, text, { mode: 0o600 })
  assert.ok(existsSync(evidencePath), 'Lease/test wrapper failed before producing actual child evidence; not a mutant kill.')
  const lease = JSON.parse(readFileSync(evidencePath, 'utf8')) as LeaseEvidence
  // Preserve actual child timeout/error separately from flock queue waiting.
  if (lease.error && !result.error) Object.assign(result, { error: Object.assign(new Error(lease.error), { code: lease.error }) })
  const child: Child = { command: 'flock', args: flockArgs, actualCommand: process.execPath, actualArgs: args, cwd,
    status: lease.status, signal: lease.signal, error: lease.error, durationMs: lease.durationMs,
    leaseWaitMs: Math.max(0, lease.acquiredAtMs - queuedAt), leaseEvidence: lease, leaseEvidenceFile: evidencePath, leaseEvidenceSha256: hash(readFileSync(evidencePath)),
    log, logSha256: hash(text), counts: counts(text) }
  console.log(`END ${tag} status=${lease.status} durationMs=${lease.durationMs} leaseWaitMs=${child.leaseWaitMs}`)
  return { child, result, text }
}
const identityAt = (cwd: string): Identity => {
  const result = spawnSync(process.execPath, ['--import', require.resolve('tsx'), '-e', "console.log(JSON.stringify(require('./test/support/sourceIdentity').sourceIdentity()))"], { cwd, env: environment, encoding: 'utf8', timeout: 30_000, maxBuffer: 1024 * 1024 })
  assert.equal(result.status, 0, 'A complete mutant source identity must be available.')
  return JSON.parse(result.stdout.trim()) as Identity
}
const escapePattern = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const classify = (run: ReturnType<typeof execute>, mutation: Mutation): { outcome: Outcome; reason: string } => {
  const helper = classifyMutation(run.result, mutation.failure)
  if (helper === 'timed-out' || run.child.error === 'ETIMEDOUT') return { outcome: 'timed-out', reason: 'Execution/test/transport timeout; never an intended kill.' }
  if (run.child.signal !== null || run.child.error !== null || run.child.status === null) return { outcome: 'invalid', reason: 'Actual test child was signalled, errored or has no exit status; never an intended kill.' }
  // The accepted boundary cases preserve real transport failures separately.
  // A final expected413 assertion cannot turn an aborted/reset request into a kill.
  if (mutation.test === 'Hbytes' || mutation.test === 'Henvelope') {
    const marker = mutation.test === 'Hbytes' ? 'workbook-import-decoded-byte-boundary' : 'handover-export-one-MiB-envelope'
    const line = run.text.split('\n').find(value => value.includes(`{"case":"${marker}"`))
    let observation: { oversize?: { responseReceived?: boolean; transportError?: { name?: string; code?: string; causeCode?: string } }; publicStateAfterOversize?: { ok: boolean }; publicStateAfterRetry?: { ok: boolean }; smallNoLayoutRetry?: { ok: boolean }; normalRetry?: { ok: boolean } } | undefined
    try { if (line) observation = JSON.parse(line.slice(line.indexOf('{'))) } catch { /* unqualified observation */ }
    const transport = observation?.oversize?.transportError
    if (transport && /Timeout|Abort|ETIMEDOUT/.test(`${transport.name} ${transport.code} ${transport.causeCode}`)) return { outcome: 'timed-out', reason: 'Actual request aborted/timed out; no HTTP response criterion qualified.' }
    if (observation && observation.oversize?.responseReceived !== true) return { outcome: 'invalid', reason: 'Actual transport returned no response; no cause inferred and no syntheticResponse.' }
    if (helper === 'killed' && (!observation || observation.publicStateAfterOversize?.ok !== true || observation.publicStateAfterRetry?.ok !== true || (observation.smallNoLayoutRetry ?? observation.normalRetry)?.ok !== true)) return { outcome: 'invalid', reason: 'Independent public-state/liveness prerequisites did not all pass.' }
  }
  if (/intercepts pointer events|Target page, context or browser has been closed|element is not attached|page\.click: Timeout/i.test(run.text)) return { outcome: 'invalid', reason: 'Native actionability/precondition failure, not the intended rule assertion.' }
  const selection = tests[mutation.test]
  const selectedFailed = run.text.includes(`✖ ${selection.name} (`) || run.text.includes(`not ok 1 - ${selection.name}`)
  const selectedPassed = run.text.includes(`✔ ${selection.name} (`) || run.text.includes(`ok 1 - ${selection.name}`)
  const count = run.child.counts
  if (run.child.status === 0 && count.tests === 0) return { outcome: 'uncovered', reason: 'No selected accepted case executed.' }
  if (count.tests !== 1 || count.cancelled !== 0 || count.skipped !== 0 || (!selectedFailed && !selectedPassed)) return { outcome: 'invalid', reason: 'Selected case did not execute exactly once to a qualified assertion result.' }
  if (helper === 'killed' && selectedFailed && count.fail === 1) return { outcome: 'killed', reason: `Only the declared existing public assertion failed: ${mutation.failure}` }
  if (helper === 'survived' && selectedPassed && count.pass === 1) return { outcome: 'survived', reason: 'The selected accepted behavior still passed with the regression.' }
  return { outcome: 'invalid', reason: 'Failure did not match the exact declared intended criterion, or infrastructure/preconditions failed.' }
}
let directory: string | undefined
save()
try {
  // Fail closed before expensive baseline work if any reviewed exact anchor drifted.
  for (const mutation of mutations) {
    let source = readFileSync(resolve(mutation.file), 'utf8')
    assert.equal(hash(source), mutation.originalSha256, `${mutation.id}: reviewed original source bytes changed`)
    for (const edit of mutation.edits) {
      assert.equal(source.split(edit.before).length, 2, `${mutation.id}: anchor must occur exactly once`)
      source = source.replace(edit.before, edit.after)
    }
    assert.equal(hash(source), mutation.preparedMutatedSha256)
  }
  for (const [key, expected] of [['Hrollback', 6], ['Nimport', 7]] as const) {
    const baseline = execute(root, ['--import', require.resolve('tsx'), '--test', '--test-concurrency=1', tests[key].file], `baseline-${key.startsWith('H') ? 'http6' : 'native7'}`, 1_800_000)
    report.baselines.push(baseline.child)
    save()
    assertFrozen()
    if (!baseline.child.leaseEvidence.cleanupVerified) report.baseline = 'failed-cleanup'
    assertClean(baseline.child)
    const count = baseline.child.counts
    if (baseline.result.error || baseline.child.status !== 0 || count.tests !== expected || count.pass !== expected || count.fail !== 0 || count.skipped !== 0 || count.cancelled !== 0) {
      report.baseline = baseline.child.error === 'ETIMEDOUT' || /testTimeoutFailure|ETIMEDOUT/.test(baseline.text) ? 'timed-out' : 'failed'
      throw new Error('Unmodified seven-native/six-HTTP baseline did not fully pass; no mutant may run.')
    }
  }
  report.baseline = 'passed13'
  save()
  console.log('BASELINE PASSED 13')
  directory = mkdtempSync(join(tmpdir(), 'diginext-workbook-mutations-'))
  for (const mutation of mutations) {
    assertFrozen()
    const workspace = join(directory, mutation.id)
    try {
      copyMutationWorkspace(workspace, testedInputs.inputs)
      const originalInputs = identityAt(workspace)
      assert.deepEqual(originalInputs.inputs, testedInputs.inputs)
      const original = readFileSync(join(workspace, mutation.file), 'utf8')
      assert.equal(hash(original), mutation.originalSha256)
      let changed = original
      for (const edit of mutation.edits) {
        assert.equal(changed.split(edit.before).length, 2, `${mutation.id}: copied anchor must occur once`)
        changed = changed.replace(edit.before, edit.after)
      }
      writeFileSync(join(workspace, mutation.file), changed)
      assert.equal(hash(changed), mutation.preparedMutatedSha256)
      const mutatedInputs = identityAt(workspace)
      assert.deepEqual(Object.keys(mutatedInputs.inputs), Object.keys(testedInputs.inputs))
      assert.deepEqual(Object.keys(testedInputs.inputs).filter(file => mutatedInputs.inputs[file] !== testedInputs.inputs[file]), [mutation.file])
      const selection = tests[mutation.test]
      const run = execute(workspace, ['--import', require.resolve('tsx'), '--test', '--test-concurrency=1', '--test-name-pattern', `^${escapePattern(selection.name)}$`, selection.file], mutation.id, selection.timeoutMs + 30_000)
      const afterInputs = identityAt(workspace)
      assert.deepEqual(afterInputs.inputs, mutatedInputs.inputs)
      const outcome = run.child.leaseEvidence.cleanupVerified ? classify(run, mutation) : { outcome: 'invalid' as const, reason: 'Owned cleanup failed inside the exclusive lease; never an intended kill.' }
      report.outcomes.push({ id: mutation.id, ...outcome, selection, failureCriterion: mutation.failure, originalSha256: hash(original), mutatedSha256: hash(changed), originalInputTreeSha256: originalInputs.inputTreeSha256, mutatedInputs, afterInputs, sourceUnchangedAfterTest: true, child: run.child })
      save()
      assertFrozen()
      assertClean(run.child)
      console.log(`${outcome.outcome}: ${mutation.id}`)
      if (['invalid', 'timed-out', 'uncovered'].includes(outcome.outcome)) throw new Error('Stopped for unqualified mutation outcome; inspect saved evidence before any separate release.')
    } finally { rmSync(workspace, { recursive: true, force: true }) }
  }
  report.completed = true
} catch (error) {
  report.stopReason = error instanceof Error ? error.message : String(error)
  console.error(report.stopReason)
  process.exitCode = 1
} finally {
  if (directory) rmSync(directory, { recursive: true, force: true })
  report.cleanupVerified = [...report.baselines, ...report.outcomes.map(result => result.child)].every(child => child.leaseEvidence.cleanupVerified)
  report.afterInputs = sourceIdentity()
  report.sourceUnchangedBeforeAndAfter = JSON.stringify(report.afterInputs.inputs) === JSON.stringify(testedInputs.inputs)
  report.finishedAt = new Date().toISOString()
  save()
}
console.log(JSON.stringify({ report: output, reportSha256: hash(readFileSync(output)), baseline: report.baseline, completed: report.completed, declaredMutantTotals: report.declaredMutantTotals, notRun: report.notRun, coverageLimitations, cleanupVerified: report.cleanupVerified }))
if (!report.completed || report.baseline !== 'passed13' || !report.cleanupVerified || !report.sourceUnchangedBeforeAndAfter || report.outcomes.some(result => result.outcome !== 'killed')) process.exitCode = 1
