CREATE TABLE `arena_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rooms` (
	`code` text PRIMARY KEY NOT NULL,
	`pid` text NOT NULL,
	`host` text NOT NULL,
	`guest` text,
	`items` text NOT NULL,
	`deadline` integer,
	`first` text,
	`second` text
);
