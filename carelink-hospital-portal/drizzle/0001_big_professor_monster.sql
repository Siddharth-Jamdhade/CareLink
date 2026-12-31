CREATE TABLE `rag_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`patient_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`data` text NOT NULL,
	`status` text NOT NULL,
	`urgency` integer DEFAULT 0 NOT NULL,
	`record_id` text,
	`reviewed_by` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rag_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`content` text NOT NULL,
	`metadata` text NOT NULL,
	`embedding` text NOT NULL,
	`model` text NOT NULL
);
