import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Client } from "pg";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDirectory, "../../..");
const outputDirectory = path.join(repoRoot, "docs", "database");
const names = [
  "DATABASE-INVENTORY.md", "DATA-DICTIONARY.md", "TABLE-RELATIONSHIPS.md",
  "DATABASE-CONSTRAINTS.md", "INDEX-INVENTORY.md", "MIGRATION-HISTORY.md",
  "DATABASE-VALIDATION-MATRIX.md", "DATA-RETENTION-MATRIX.md",
  "SENSITIVE-DATA-INVENTORY.md", "DATABASE-ERD.md", "DATA-DICTIONARY.csv",
];

dotenv.config({ path: path.join(repoRoot, ".env"), quiet: true });
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not configured; no files were generated.");
let parsed;
try { parsed = new URL(url); } catch { throw new Error("DATABASE_URL is invalid; no files were generated."); }
if (!(["postgresql:", "postgres:"].includes(parsed.protocol) && ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname))) {
  throw new Error("Refusing a non-local database host; no files were generated.");
}
if (parsed.port !== "5432" || parsed.pathname !== "/uokay") {
  throw new Error("Refusing a database other than the native local uokay database on port 5432; no files were generated.");
}

function cell(value) {
  return String(value ?? "Not specified").replace(/\r?\n/g, " ").replace(/\|/g, "\\|").replace(/`/g, "\\`");
}

function table(headers, rows) {
  if (rows.some((row) => row.length !== headers.length)) throw new Error("Markdown table has an inconsistent row width.");
  const line = (items) => `| ${items.map(cell).join(" | ")} |`;
  return [line(headers), line(headers.map(() => "---")), ...rows.map(line)].join("\n");
}

function csv(headers, rows) {
  if (rows.some((row) => row.length !== headers.length)) throw new Error("CSV has an inconsistent row width.");
  const quote = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const result = [headers, ...rows].map((row) => row.map(quote).join(",")).join("\r\n") + "\r\n";
  validateCsv(result, headers.length);
  return result;
}

function validateCsv(text, expectedColumns) {
  let quoted = false;
  let columns = 1;
  const widths = [];
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' && quoted && text[index + 1] === '"') index += 1;
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) columns += 1;
    else if (char === "\n" && !quoted) { widths.push(columns); columns = 1; }
  }
  if (quoted || widths.length < 2 || widths.some((width) => width !== expectedColumns)) throw new Error("CSV quoting/column validation failed.");
}

function validateMarkdown(text) {
  for (const line of text.split("\n")) {
    if (!line.startsWith("| ")) continue;
    let count = 0;
    let escaped = false;
    for (const char of line) {
      if (char === "|" && !escaped) count += 1;
      escaped = char === "\\" && !escaped;
      if (char !== "\\") escaped = false;
    }
    if (count < 3) throw new Error("Markdown table row is malformed.");
  }
}

const qualified = (schema, name) => `${schema}.${name}`;
const sqlAction = (code) => ({ a: "NO ACTION", r: "RESTRICT", c: "CASCADE", n: "SET NULL", d: "SET DEFAULT" })[code] ?? "Unknown";
const constraintAction = (constraint, code) => constraint.kind === "f" ? sqlAction(code) : "Not applicable";
const typeName = (code) => ({ p: "PRIMARY KEY", u: "UNIQUE", f: "FOREIGN KEY", c: "CHECK", x: "EXCLUSION" })[code] ?? `OTHER ${code}`;

async function getModels() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const runtimeModels = prisma._runtimeDataModel?.models ?? {};
    const models = Object.entries(runtimeModels).map(([name, model]) => ({
      name, table: model.dbName || name, schema: model.schema || "public",
      fields: model.fields.filter((field) => field.kind === "scalar" || field.kind === "enum"),
    }));
    if (!models.length) throw new Error("Prisma runtime model metadata is unavailable.");
    if (models.some((model) => model.schema !== "public")) throw new Error("Only the public Prisma schema is supported by this generator.");
    if (models.some((model) => model.fields.some((field) => field.dbName && field.dbName !== field.name))) throw new Error("Prisma field @map mappings need explicit generator support.");
    return models;
  } finally { await prisma.$disconnect(); }
}

async function getCatalog() {
  const client = new Client({ connectionString: url, application_name: "uokay-db-docs", options: "-c default_transaction_read_only=on" });
  try {
    await client.connect();
    await client.query("BEGIN READ ONLY");
    const tables = await client.query(`SELECT c.oid::text AS oid, n.nspname AS schema, c.relname AS name, pg_catalog.obj_description(c.oid, 'pg_class') AS comment FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname`);
    const columns = await client.query(`SELECT n.nspname AS schema, c.relname AS table, a.attname AS name, pg_catalog.format_type(a.atttypid,a.atttypmod) AS sql_type, t.typname AS type_name, t.typtype AS type_kind, NOT a.attnotnull AS nullable, pg_catalog.pg_get_expr(d.adbin,d.adrelid) AS default_expr, a.attidentity AS identity_kind, a.attgenerated AS generated_kind, pg_catalog.col_description(c.oid,a.attnum) AS comment, a.attnum AS ordinal FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid JOIN pg_catalog.pg_type t ON t.oid=a.atttypid LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`);
    const constraints = await client.query(`SELECT c.conname AS name,c.contype AS kind,ns.nspname AS schema,child.relname AS table,parent.relname AS parent,c.convalidated AS validated,c.condeferrable AS deferrable,c.condeferred AS deferred,c.confdeltype AS on_delete,c.confupdtype AS on_update,pg_catalog.pg_get_constraintdef(c.oid,true) AS definition,pg_catalog.array_to_json(ARRAY(SELECT a.attname FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord))::text AS columns_json,pg_catalog.array_to_json(ARRAY(SELECT a.attname FROM unnest(c.confkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.confrelid AND a.attnum=k.attnum ORDER BY k.ord))::text AS parent_columns_json FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class child ON child.oid=c.conrelid JOIN pg_catalog.pg_namespace ns ON ns.oid=child.relnamespace LEFT JOIN pg_catalog.pg_class parent ON parent.oid=c.confrelid WHERE ns.nspname='public' ORDER BY child.relname,c.contype,c.conname`);
    const indexes = await client.query(`SELECT ns.nspname AS schema,t.relname AS table,i.relname AS name,x.indisprimary AS primary,x.indisunique AS unique,x.indisvalid AS valid,pg_catalog.pg_get_indexdef(x.indexrelid) AS definition FROM pg_catalog.pg_index x JOIN pg_catalog.pg_class t ON t.oid=x.indrelid JOIN pg_catalog.pg_class i ON i.oid=x.indexrelid JOIN pg_catalog.pg_namespace ns ON ns.oid=t.relnamespace WHERE ns.nspname='public' ORDER BY t.relname,i.relname`);
    const enums = await client.query(`SELECT n.nspname AS schema,t.typname AS name,pg_catalog.array_to_json(array_agg(e.enumlabel ORDER BY e.enumsortorder))::text AS labels FROM pg_catalog.pg_type t JOIN pg_catalog.pg_enum e ON e.enumtypid=t.oid JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' GROUP BY n.nspname,t.typname ORDER BY t.typname`);
    const migrationRows = await client.query(`SELECT migration_name,started_at,finished_at,rolled_back_at FROM public._prisma_migrations ORDER BY migration_name,started_at`);
    await client.query("COMMIT");
    return { tables: tables.rows, columns: columns.rows, constraints: constraints.rows.map((item) => ({ ...item, columns: JSON.parse(item.columns_json ?? "[]"), parent_columns: JSON.parse(item.parent_columns_json ?? "[]") })), indexes: indexes.rows, enums: enums.rows.map((item) => ({ ...item, values: JSON.parse(item.labels) })), migrations: migrationRows.rows };
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    throw new Error("Could not read local UOkay PostgreSQL catalog metadata; database details were suppressed.");
  } finally { await client.end().catch(() => undefined); }
}

async function getMigrationNames() {
  const entries = await readdir(path.join(repoRoot, "apps", "api", "prisma", "migrations"), { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

function assertCatalogMatches(models, catalog, migrationNames) {
  const appNames = models.map((model) => qualified(model.schema, model.table));
  const liveNames = catalog.tables.map((item) => qualified(item.schema, item.name));
  const expectedNames = [...appNames, "public._prisma_migrations"].sort();
  const actualNames = [...liveNames].sort();
  const missingTables = expectedNames.filter((name) => !actualNames.includes(name));
  const extraTables = actualNames.filter((name) => !expectedNames.includes(name));
  if (missingTables.length || extraTables.length) {
    throw new Error(`Schema mismatch: Prisma models=${models.length}; expected live tables=${expectedNames.length}; found=${actualNames.length}; missing=${missingTables.join("|") || "none"}; extra=${extraTables.join("|") || "none"}.`);
  }

  const catalogColumns = new Set(catalog.columns.map((column) => qualified(column.schema, column.table) + `.${column.name}`));
  const expectedColumns = models.flatMap((model) => model.fields.map((field) => qualified(model.schema, model.table) + `.${field.name}`));
  const missingColumns = expectedColumns.filter((name) => !catalogColumns.has(name));
  const expectedColumnSet = new Set(expectedColumns);
  const extraColumns = catalog.columns
    .filter((column) => column.table !== "_prisma_migrations")
    .map((column) => qualified(column.schema, column.table) + `.${column.name}`)
    .filter((name) => !expectedColumnSet.has(name));
  if (missingColumns.length || extraColumns.length) {
    throw new Error(`Column mismatch: missing=${missingColumns.join("|") || "none"}; extra=${extraColumns.join("|") || "none"}.`);
  }

  const applied = new Set(catalog.migrations.filter((row) => row.finished_at && !row.rolled_back_at).map((row) => row.migration_name));
  const pending = migrationNames.filter((name) => !applied.has(name));
  const unknownApplied = [...applied].filter((name) => !migrationNames.includes(name));
  if (pending.length || unknownApplied.length) {
    throw new Error(`Migration mismatch: not applied=${pending.join("|") || "none"}; applied without local file=${unknownApplied.join("|") || "none"}.`);
  }
}

function safeComment(value) {
  if (!value) return "Not specified in schema or database comments";
  if (/(password|secret|token|credential|api.?key)\s*[:=]/i.test(value)) return "Omitted because the comment may contain credential-like text";
  return value;
}

function buildDocuments(models, catalog, migrationNames) {
  const modelByTable = new Map(models.map((model) => [qualified(model.schema, model.table), model]));
  const columnsByTable = new Map();
  const constraintsByTable = new Map();
  for (const column of catalog.columns) {
    const key = qualified(column.schema, column.table);
    columnsByTable.set(key, [...(columnsByTable.get(key) ?? []), column]);
  }
  for (const constraint of catalog.constraints) {
    const key = qualified(constraint.schema, constraint.table);
    constraintsByTable.set(key, [...(constraintsByTable.get(key) ?? []), constraint]);
  }
  const enumValues = new Map(catalog.enums.map((item) => [item.name, item.values.join(", ")]));
  const tableNames = catalog.tables.map((item) => qualified(item.schema, item.name)).sort();
  const invocation = "\n\nRegenerate from the repository root: `node apps/api/scripts/generate-database-docs.mjs`. The generator opens a read-only transaction against system PostgreSQL database `uokay` on localhost:5432, reads catalog metadata only, and does not query application rows or alter the schema.\n";
  const generatedAt = new Date().toISOString();
  const marker = `<!-- Generated by the database documentation generator at ${generatedAt}. -->\n\n`;
  const dictionaryRows = [];
  const dictionarySections = [];

  for (const tableName of tableNames) {
    const model = modelByTable.get(tableName);
    const tableInfo = catalog.tables.find((item) => qualified(item.schema, item.name) === tableName);
    const tableColumns = columnsByTable.get(tableName) ?? [];
    const tableConstraints = constraintsByTable.get(tableName) ?? [];
    const fields = new Map((model?.fields ?? []).map((field) => [field.name, field]));
    const rows = tableColumns.map((column) => {
      const field = fields.get(column.name);
      const relatedConstraints = tableConstraints.filter((constraint) => (constraint.columns ?? []).includes(column.name));
      const pk = relatedConstraints.some((constraint) => constraint.kind === "p") ? "Yes" : "No";
      const fk = relatedConstraints.filter((constraint) => constraint.kind === "f").map((constraint) => `${constraint.name} -> ${constraint.parent}(${(constraint.parent_columns ?? []).join(", ")})`).join("; ") || "None";
      const unique = relatedConstraints.filter((constraint) => ["p", "u"].includes(constraint.kind)).map((constraint) => `${constraint.name} (${(constraint.columns ?? []).join(", ")})`).join("; ") || "None";
      const checks = relatedConstraints.filter((constraint) => constraint.kind === "c").map((constraint) => `${constraint.name}: ${constraint.definition}`);
      const fkRule = relatedConstraints.filter((constraint) => constraint.kind === "f").map((constraint) => `${constraint.name}: references ${constraint.parent}`);
      const defaultValue = /(password|secret|token|codehash|salt)/i.test(column.name) && column.default_expr ? "[redacted sensitive-column default]" : column.default_expr ?? "Not specified";
      const allowed = column.type_kind === "e" ? enumValues.get(column.type_name) ?? "Not specified" : checks.length ? checks.join("; ") : "Not specified";
      const rule = [...checks, ...fkRule].join("; ") || (column.nullable ? "No column-level database rule" : "NOT NULL");
      const prismaType = field ? `${field.type}${field.isList ? "[]" : ""}` : "Not represented in Prisma model";
      dictionaryRows.push([tableName, column.name, column.sql_type, prismaType, column.nullable ? "Yes" : "No", defaultValue, pk, fk, unique, column.sql_type.match(/\((\d+)\)/)?.[1] ?? "Not specified", allowed, rule, safeComment(column.comment), "Not specified", "Not specified", "Not specified"]);
      return [column.name, column.sql_type, prismaType, column.nullable ? "Yes" : "No", defaultValue, pk, fk, unique, column.sql_type.match(/\((\d+)\)/)?.[1] ?? "Not specified", allowed, rule, safeComment(column.comment)];
    });
    const modelLabel = model?.name ?? "Prisma migration metadata";
    dictionarySections.push(`## ${tableName}\n\n- Prisma model: \`${modelLabel}\`\n- Table purpose: ${safeComment(tableInfo?.comment)}\n- Owning module, screens, related APIs, access permissions, retention, and hard-delete restrictions: Not specified by schema/catalog evidence.\n- Example values: Not queried; this generator never reads application rows.\n\n${table(["Column", "SQL type", "Prisma type", "Nullable", "Database default", "PK", "FK", "Unique", "Length", "Allowed values / CHECK", "Database validation", "Comment / meaning"], rows)}`);
  }

  const inventoryRows = catalog.tables.map((item) => {
    const key = qualified(item.schema, item.name);
    return [item.schema, item.name, modelByTable.get(key)?.name ?? "Prisma migration metadata", (columnsByTable.get(key) ?? []).length,
      modelByTable.has(key) ? "Application table" : "Migration bookkeeping", safeComment(item.comment)];
  });

  const relationshipRows = catalog.constraints.filter((item) => item.kind === "f").map((item) => [item.schema, item.table,
    (item.columns ?? []).join(", "), item.name, item.parent, (item.parent_columns ?? []).join(", "), sqlAction(item.on_delete), sqlAction(item.on_update), item.validated ? "Yes" : "No"]);

  const constraintRows = catalog.constraints.map((item) => [item.schema, item.table, item.name, typeName(item.kind),
    (item.columns ?? []).join(", ") || "Not specified", item.definition, item.parent ?? "Not applicable", constraintAction(item, item.on_delete),
    constraintAction(item, item.on_update), item.validated ? "Yes" : "No", item.deferrable ? (item.deferred ? "Initially deferred" : "Initially immediate") : "Not deferrable"]);

  const indexRows = catalog.indexes.map((item) => [item.schema, item.table, item.name, item.primary ? "Yes" : "No", item.unique ? "Yes" : "No", item.valid ? "Yes" : "No", item.definition]);

  const migrationRows = migrationNames.map((name) => {
    const records = catalog.migrations.filter((row) => row.migration_name === name);
    const latest = records.at(-1);
    const status = !latest ? "Not applied" : latest.finished_at && !latest.rolled_back_at ? "Applied" : latest.rolled_back_at ? "Rolled back" : "Started; no successful finish recorded";
    return [name, status, latest?.started_at?.toISOString?.() ?? "Not recorded", latest?.finished_at?.toISOString?.() ?? "Not recorded", records.length];
  });
  migrationRows.push(...catalog.migrations.filter((row) => !migrationNames.includes(row.migration_name)).map((row) => [row.migration_name, "Applied record without local migration directory", row.started_at?.toISOString?.() ?? "Not recorded", row.finished_at?.toISOString?.() ?? "Not recorded", 1]));

  let validationId = 1;
  const validationRows = [];
  for (const item of catalog.constraints) {
    validationRows.push([`DBV-${String(validationId++).padStart(3, "0")}`, qualified(item.schema, item.table), item.name, typeName(item.kind), item.definition,
      "PostgreSQL constraint", item.validated ? "Validated/enforced" : "Not validated", "Not specified", "pg_constraint catalog"]);
  }
  for (const column of catalog.columns.filter((item) => !item.nullable)) {
    validationRows.push([`DBV-${String(validationId++).padStart(3, "0")}`, qualified(column.schema, column.table), column.name, "NOT NULL", `${column.name} IS NOT NULL`,
      "PostgreSQL attribute", "Enforced", "Not specified", "pg_attribute.attnotnull"]);
  }
  for (const column of catalog.columns.filter((item) => item.type_kind === "e")) {
    validationRows.push([`DBV-${String(validationId++).padStart(3, "0")}`, qualified(column.schema, column.table), column.name, "ENUM", enumValues.get(column.type_name) ?? "Not specified",
      "PostgreSQL enum type", "Enforced", "Not specified", "pg_enum labels"]);
  }

  const retentionRows = catalog.tables.map((item) => {
    const tableColumns = columnsByTable.get(qualified(item.schema, item.name)) ?? [];
    const tableConstraints = constraintsByTable.get(qualified(item.schema, item.name)) ?? [];
    const softDelete = tableColumns.filter((column) => /^(deletedat|deleted_at|archivedat|archived_at)$/i.test(column.name)).map((column) => column.name);
    const deleteActions = tableConstraints.filter((constraint) => constraint.kind === "f").map((constraint) => `${constraint.name}: ${sqlAction(constraint.on_delete)}`);
    return [item.schema, item.name, "Not specified", "Not specified", softDelete.join(", ") || "No dedicated soft-delete field detected", deleteActions.join("; ") || "No outgoing FK delete actions", "Included in local database backup; table-specific policy not specified"];
  });

  const sensitiveRows = catalog.tables.flatMap((item) => (columnsByTable.get(qualified(item.schema, item.name)) ?? []).map((column) => [
    item.schema, item.name, column.name, column.sql_type, "Not specified", "Not specified", "Not specified", "Not specified", "Structural inventory only; no row values queried"]));

  const erd = ["erDiagram"];
  const applicationTables = tableNames.filter((key) => modelByTable.has(key));
  for (const tableName of applicationTables) {
    const simpleName = tableName.split(".").at(-1);
    const columns = columnsByTable.get(tableName) ?? [];
    const constraints = constraintsByTable.get(tableName) ?? [];
    const primary = new Set(constraints.filter((item) => item.kind === "p").flatMap((item) => item.columns ?? []));
    const foreign = new Set(constraints.filter((item) => item.kind === "f").flatMap((item) => item.columns ?? []));
    erd.push(`  ${simpleName} {`);
    for (const column of columns.filter((item) => primary.has(item.name) || foreign.has(item.name))) {
      const type = column.type_kind === "e" ? "enum" : column.sql_type.split("(")[0].replace(/[^a-zA-Z0-9_]/g, "_");
      const key = [primary.has(column.name) ? "PK" : "", foreign.has(column.name) ? "FK" : ""].filter(Boolean).join(",");
      erd.push(`    ${type} ${column.name}${key ? ` ${key}` : ""}`);
    }
    erd.push("  }");
  }
  for (const item of catalog.constraints.filter((constraint) => constraint.kind === "f")) {
    const childName = qualified(item.schema, item.table);
    if (!modelByTable.has(childName) || !modelByTable.has(qualified(item.schema, item.parent))) continue;
    const childColumns = item.columns ?? [];
    const unique = (constraintsByTable.get(childName) ?? []).some((other) => ["p", "u"].includes(other.kind) && (other.columns ?? []).length === childColumns.length && childColumns.every((column) => (other.columns ?? []).includes(column)));
    const optional = childColumns.some((name) => (columnsByTable.get(childName) ?? []).find((column) => column.name === name)?.nullable);
    erd.push(`  ${item.parent} ${optional ? "o|" : "||"}--${unique ? "o|" : "o{"} ${item.table} : ${item.name}`);
  }

  const dictionaryCsvHeaders = ["Table", "Column", "SQL type", "Prisma type", "Nullable", "Database default", "Primary key", "Foreign key", "Unique", "Length", "Allowed values / CHECK", "Database validation", "Comment / meaning", "Sensitivity classification", "Encryption", "Masking"];
  const docs = new Map([
    ["DATABASE-INVENTORY.md", marker + `# Database inventory\n\nGenerated from the Prisma runtime model and live system PostgreSQL catalog. Database: \`uokay\`; schema: \`public\`.\n\n- Prisma models: ${models.length}\n- Application tables: ${applicationTables.length}\n- Live public tables including Prisma migration bookkeeping: ${catalog.tables.length}\n- Application columns: ${catalog.columns.filter((item) => item.table !== "_prisma_migrations").length}\n- Migration directories: ${migrationNames.length}\n- Completed matching migrations: ${new Set(catalog.migrations.filter((item) => item.finished_at && !item.rolled_back_at).map((item) => item.migration_name)).size}\n- Application row contents queried: No\n\n${table(["Schema", "Table", "Prisma model", "Columns", "Object category", "Database comment"], inventoryRows)}${invocation}`],
    ["DATA-DICTIONARY.md", marker + `# Data dictionary\n\nGenerated structural facts from the Prisma runtime model and PostgreSQL column, constraint, and enum catalogs. Example values are not queried. Business meanings, ownership, screens, access permissions, retention, sensitivity classification, encryption, and masking are marked \`Not specified\` when absent from source comments/schema.\n\n${dictionarySections.join("\n\n")}${invocation}`],
    ["TABLE-RELATIONSHIPS.md", marker + `# Table relationships\n\nForeign-key relationships, nullability, and referential actions come from live PostgreSQL constraints.\n\n${table(["Schema", "Child table", "Child columns", "Constraint", "Parent table", "Parent columns", "On delete", "On update", "Validated"], relationshipRows)}${invocation}`],
    ["DATABASE-CONSTRAINTS.md", marker + `# Database constraints\n\nStructural constraints from the live PostgreSQL catalog; application-level validation is not inferred.\n\n${table(["Schema", "Table", "Constraint", "Type", "Columns", "Definition", "Referenced table", "On delete", "On update", "Validated", "Deferral"], constraintRows)}${invocation}`],
    ["INDEX-INVENTORY.md", marker + `# Index inventory\n\nIndex definitions and validity from the live PostgreSQL catalog.\n\n${table(["Schema", "Table", "Index", "Primary", "Unique", "Valid", "Definition"], indexRows)}${invocation}`],
    ["MIGRATION-HISTORY.md", marker + `# Migration history\n\nMigration directories are compared with the Prisma migration ledger. Migration SQL and application rows are not printed.\n\n${table(["Migration", "Status", "Started at UTC", "Finished at UTC", "Ledger records"], migrationRows)}${invocation}`],
    ["DATABASE-VALIDATION-MATRIX.md", marker + `# Database validation matrix\n\nIncludes PostgreSQL constraints, NOT NULL attributes, and enum domains only. Client/service validations and user-facing errors require separate documentation.\n\n${table(["Validation ID", "Table", "Constraint/column", "Kind", "Database rule", "Enforcement layer", "Catalog status", "Application error code", "Evidence"], validationRows)}${invocation}`],
    ["DATA-RETENTION-MATRIX.md", marker + `# Data retention matrix\n\nSchema structure does not define product retention duration or business data ownership. Those values remain \`Not specified\`; FK delete actions and soft-delete fields are structural facts only.\n\n${table(["Schema", "Table", "Retention duration", "Data owner", "Soft-delete columns", "Outgoing FK delete behavior", "Backup evidence"], retentionRows)}${invocation}`],
    ["SENSITIVE-DATA-INVENTORY.md", marker + `# Sensitive data inventory\n\nThis is a structural field inventory only. Classification, encryption, masking, access policy, and retention are \`Not specified\` pending owner review. No application row values were read.\n\n${table(["Schema", "Table", "Column", "SQL type", "Classification", "Encryption", "Masking", "Retention", "Evidence note"], sensitiveRows)}${invocation}`],
    ["DATABASE-ERD.md", marker + `# Database ERD\n\nGenerated from live PostgreSQL foreign keys; relationship optionality and cardinality use column nullability and unique constraints.\n\n\`\`\`mermaid\n${erd.join("\n")}\n\`\`\`${invocation}`],
    ["DATA-DICTIONARY.csv", csv(dictionaryCsvHeaders, dictionaryRows)],
  ]);
  for (const [name, contents] of docs) if (name.endsWith(".md")) validateMarkdown(contents);
  if (docs.size !== names.length || [...docs.keys()].some((name) => !names.includes(name))) throw new Error("Generated artifact list validation failed.");
  return { docs, applicationTables, dictionaryRows, dictionaryCsvHeaders };
}

const [models, migrationNames] = await Promise.all([getModels(), getMigrationNames()]);
const catalog = await getCatalog();
assertCatalogMatches(models, catalog, migrationNames);
const generated = buildDocuments(models, catalog, migrationNames);
await mkdir(outputDirectory, { recursive: true });
for (const name of names) await writeFile(path.join(outputDirectory, name), generated.docs.get(name), "utf8");
console.log(`Generated ${names.length} database artifacts in docs/database.`);
console.log(`Validated ${models.length} Prisma models; ${catalog.tables.length} public tables; ${generated.applicationTables.length} application tables; ${generated.dictionaryRows.length} documented columns; ${migrationNames.length} applied migrations.`);
console.log(`Markdown tables and CSV (${generated.dictionaryCsvHeaders.length} columns per row) validated. Application rows queried: 0; schema changes: 0.`);
