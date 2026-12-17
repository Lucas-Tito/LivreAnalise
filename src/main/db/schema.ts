import { sql } from 'drizzle-orm'
import {
  blob,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex
} from 'drizzle-orm/sqlite-core'
import type { PageArea } from '@shared/types'

export const projectMeta = sqliteTable('project_meta', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guid: text('guid').notNull(),
  name: text('name').notNull(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  appVersion: text('app_version').notNull().default('0.1.0')
})

export const documents = sqliteTable('documents', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guid: text('guid').notNull().unique(),
  name: text('name').notNull(),
  plainText: text('plain_text').notNull(),
  originalFormat: text('original_format').notNull(),
  sourceFilename: text('source_filename'),
  charCount: integer('char_count').notNull().default(0),
  importedAt: text('imported_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  // A referência a document_folders fica no DDL (ON DELETE SET NULL); aqui
  // ela formaria um ciclo de tipos entre as duas tabelas.
  folderId: integer('folder_id')
})

export const documentFolders = sqliteTable('document_folders', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guid: text('guid').notNull().unique(),
  name: text('name').notNull(),
  parentId: integer('parent_id'),
  sortOrder: integer('sort_order').notNull().default(0)
})

export const documentAttributes = sqliteTable('document_attributes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guid: text('guid').notNull().unique(),
  name: text('name').notNull(),
  type: text('type').notNull().default('text'),
  options: text('options', { mode: 'json' }).$type<string[]>().notNull().default([]),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0)
})

export const documentAttributeValues = sqliteTable(
  'document_attribute_values',
  {
    documentId: integer('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    attributeId: integer('attribute_id')
      .notNull()
      .references(() => documentAttributes.id, { onDelete: 'cascade' }),
    value: text('value').notNull()
  },
  (table) => ({
    pk: primaryKey({ columns: [table.documentId, table.attributeId] })
  })
)

export const documentFiles = sqliteTable('document_files', {
  documentId: integer('document_id')
    .primaryKey()
    .references(() => documents.id, { onDelete: 'cascade' }),
  mimeType: text('mime_type').notNull(),
  data: blob('data', { mode: 'buffer' }).notNull(),
  sha256: text('sha256').notNull()
})

export const codes = sqliteTable('codes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guid: text('guid').notNull().unique(),
  name: text('name').notNull(),
  color: text('color').notNull().default('#2563eb'),
  description: text('description'),
  parentId: integer('parent_id'),
  isCategory: integer('is_category', { mode: 'boolean' }).notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`)
})

export const collections = sqliteTable('code_groups', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guid: text('guid').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0)
})

export const collectionMembers = sqliteTable(
  'code_group_members',
  {
    collectionId: integer('group_id')
      .notNull()
      .references(() => collections.id, { onDelete: 'cascade' }),
    codeId: integer('code_id')
      .notNull()
      .references(() => codes.id, { onDelete: 'cascade' })
  },
  (table) => ({
    pk: primaryKey({ columns: [table.collectionId, table.codeId] })
  })
)

export const codings = sqliteTable(
  'codings',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    guid: text('guid').notNull().unique(),
    documentId: integer('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    codeId: integer('code_id')
      .notNull()
      .references(() => codes.id, { onDelete: 'cascade' }),
    startPos: integer('start_pos').notNull(),
    endPos: integer('end_pos').notNull(),
    area: text('area', { mode: 'json' }).$type<PageArea>(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`)
  },
  (table) => ({
    uniqueSpan: uniqueIndex('codings_unique_text_span')
      .on(table.documentId, table.codeId, table.startPos, table.endPos)
      .where(sql`area IS NULL`)
  })
)

export const notes = sqliteTable('notes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guid: text('guid').notNull().unique(),
  title: text('title'),
  body: text('body').notNull().default(''),
  scope: text('scope').notNull(),
  documentId: integer('document_id').references(() => documents.id, {
    onDelete: 'cascade'
  }),
  startPos: integer('start_pos'),
  endPos: integer('end_pos'),
  anchorStatus: text('anchor_status').notNull().default('attached'),
  anchorText: text('anchor_text'),
  area: text('area', { mode: 'json' }).$type<PageArea>(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`)
})

export type ProjectMetaRow = typeof projectMeta.$inferSelect
export type DocumentRow = typeof documents.$inferSelect
export type DocumentFileRow = typeof documentFiles.$inferSelect
export type CodeRow = typeof codes.$inferSelect
export type CollectionRow = typeof collections.$inferSelect
export type CodingRow = typeof codings.$inferSelect
