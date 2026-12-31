// Intentionally empty by default.
// Add Drizzle tables here when the site actually needs a database.
// See examples/d1/db/schema.ts for an opt-in example.
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
export const patients = sqliteTable('patients', { id: text('id').primaryKey(), data: text('data').notNull(), username: text('username').unique().notNull(), passwordHash: text('password_hash').notNull(), salt: text('salt').notNull() });
export const patientSessions=sqliteTable('patient_sessions',{tokenHash:text('token_hash').primaryKey(),patientId:text('patient_id').notNull().references(()=>patients.id),expiresAt:integer('expires_at').notNull()});
export const patientLoginLimits=sqliteTable('patient_login_limits',{key:text('key').primaryKey(),attempts:integer('attempts').notNull(),expiresAt:integer('expires_at').notNull()});
export const ragDocuments = sqliteTable('rag_documents',{id:text('id').primaryKey(),content:text('content').notNull(),metadata:text('metadata').notNull(),embedding:text('embedding').notNull(),model:text('model').notNull()});
export const ragCases = sqliteTable('rag_cases',{id:text('id').primaryKey(),patientId:text('patient_id').notNull(),ownerId:text('owner_id').notNull(),data:text('data').notNull(),status:text('status').notNull(),urgency:integer('urgency').notNull().default(0),recordId:text('record_id'),reviewedBy:text('reviewed_by'),createdAt:text('created_at').notNull()});
