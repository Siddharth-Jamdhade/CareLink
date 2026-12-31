CREATE TABLE `patients` (
	`id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`salt` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `patients_username_unique` ON `patients` (`username`);