CREATE TABLE `attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`pid` text,
	`uid` text,
	`name` text,
	`end` integer,
	`answers` text,
	`score` integer
);
--> statement-breakpoint
CREATE TABLE `owner` (
	`id` integer PRIMARY KEY NOT NULL,
	`uid` text
);
--> statement-breakpoint
CREATE TABLE `papers` (
	`id` text PRIMARY KEY NOT NULL,
	`data` text,
	`live` integer
);
