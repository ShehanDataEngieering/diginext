/**
 * createDummyImport.cjs
 *
 * Generates a dummy inventory Excel file in the exact format the app's
 * import parser expects. Run it from the project root:
 *
 *   node scripts/createDummyImport.cjs
 *
 * Output: dummy-import.xlsx  (in the project root directory)
 *
 * The _diginext_meta sheet identifies a sample project with id=9999.
 * Use this sample with a disposable test database; that id is not reserved.
 * Change PROJECT_ID to a known test project's id to exercise an existing
 * project instead.
 *
 * The sheet layout matches what exportProjectSheet.ts produces:
 *   Col A (index 0): blank margin
 *   Col B (index 1): Category       ← COL_CATEGORY in parser
 *   Col C (index 2): Item No
 *   Col D (index 3): Item Name      ← COL_ITEM_NAME in parser
 *   Col E (index 4): Quantity
 *   Col F (index 5): Serial Number  ← COL_SERIAL in parser
 *   Col G (index 6): Photo Evidence
 *   Col H (index 7): Audit Date     ← COL_AUDIT_DATE in parser  (dd/mm/yyyy)
 *   Col I (index 8): Remarks        ← COL_REMARKS in parser
 *
 * Row 9 contains the column headers detected by the parser.
 * Data starts at row index 10 (row 11, 1-based).
 */

const XLSX = require('xlsx')
const path = require('path')

// ── Config ────────────────────────────────────────────────────────────────
// Synthetic test id; change it to exercise a known disposable test project.
const PROJECT_ID = 9999
const PROJECT_NAME = 'Test Import - Stockholm'
const EXPORTED_AT = new Date().toISOString()
const OUTPUT_FILE = path.join(__dirname, '..', 'dummy-import.xlsx')

// ── Data rows ─────────────────────────────────────────────────────────────
// Each row: [A, B(Category), C(ItemNo), D(ItemName), E(Qty), F(Serial), G(Photo), H(AuditDate), I(Remarks)]
// Leave B and D empty on continuation rows — the parser carries the last
// seen category/item name forward (mirroring merged cells in real exports).
const DATA_ROWS = [
  // Safety Related Items — Body Harness (3 units)
  ['', 'Safety Related Items', '1', 'Body Harness',  '3', 'BH-001', '', '09/06/2026', 'Inspected, good condition'],
  ['', '',                     '',  '',              '',  'BH-002', '', '09/06/2026', ''],
  ['', '',                     '',  '',              '',  'BH-003', '', '09/06/2026', 'Strap slightly worn'],

  // Safety Related Items — Safety Helmet (2 units)
  ['', '',                     '2', 'Safety Helmet', '2', 'SH-101', '', '09/06/2026', ''],
  ['', '',                     '',  '',              '',  'SH-102', '', '09/06/2026', 'New replacement'],

  // Termination Tools — Cable Crimper (2 units)
  ['', 'Termination Tools',    '1', 'Cable Crimper', '2', 'TC-001', '', '09/06/2026', ''],
  ['', '',                     '',  '',              '',  'TC-002', '', '',            'Needs calibration'],

  // Site Tools — Power Drill (1 unit)
  ['', 'Site Tools',           '1', 'Power Drill',   '1', 'PD-201', '', '01/06/2026', 'Battery replaced'],

  // Welfare — First Aid Kit (quantity-only — no serial numbers)
  // The reconciler will create 4 anonymous item_units for this item at this
  // project, and update initial_stock accordingly.
  ['', 'Welfare',              '1', 'First Aid Kit', '4', '',       '', '09/06/2026', '4 kits on site'],
]

// ── Build the worksheet ────────────────────────────────────────────────────
// Column headers go on row 10; data starts on row 11, as in app exports.
const PADDING = Array(9).fill(['', '', '', '', '', '', '', '', ''])
const HEADERS = ['', 'Category', 'Item No', 'Item Name', 'Quantity', 'Serial Number/s', 'Initial-Photo Evidence', 'Initial Audit Date', 'Remarks']
const allRows = [...PADDING, HEADERS, ...DATA_ROWS]

const ws = XLSX.utils.aoa_to_sheet(allRows)
const wb = XLSX.utils.book_new()
XLSX.utils.book_append_sheet(wb, ws, PROJECT_NAME)

// ── Hidden meta sheet ─────────────────────────────────────────────────────
// The parser (parseImportedSheet.ts) calls readExportMarker() which looks
// for a sheet named '_diginext_meta' with these key-value rows.
const metaRows = [
  ['key',        'value'],
  ['format',     'diginext-project-inventory-v1'],
  ['projectId',   PROJECT_ID],
  ['projectName', PROJECT_NAME],
  ['exportedAt',  EXPORTED_AT],
]
const metaWs = XLSX.utils.aoa_to_sheet(metaRows)
XLSX.utils.book_append_sheet(wb, metaWs, '_diginext_meta')
wb.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 1 }] }

// ── Write file ────────────────────────────────────────────────────────────
XLSX.writeFile(wb, OUTPUT_FILE)
console.log(`✅ Created: ${OUTPUT_FILE}`)
console.log(`   Project : ${PROJECT_NAME} (test id=${PROJECT_ID})`)
console.log(`   Items   : Body Harness, Safety Helmet, Cable Crimper, Power Drill, First Aid Kit`)
console.log(`   Units   : 8 serialised units + 1 quantity-only row (4 kits)`)
console.log()
console.log('To import: paste this path into the app import box:')
console.log(`   ${OUTPUT_FILE}`)
