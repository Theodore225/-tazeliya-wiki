CREATE TABLE `mask_admins` (
	`email` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mask_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mask_members` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`alias` text NOT NULL,
	`token_hash` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`reviewed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mask_members_alias_unique` ON `mask_members` (`alias`);--> statement-breakpoint
CREATE UNIQUE INDEX `mask_members_token_hash_unique` ON `mask_members` (`token_hash`);--> statement-breakpoint
CREATE INDEX `mask_group_idx` ON `mask_members` (`group_id`);--> statement-breakpoint
CREATE TABLE `mask_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`room_id` text NOT NULL,
	`member_id` text NOT NULL,
	`alias` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `mask_rooms`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `mask_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `mask_room_cursor` ON `mask_messages` (`room_id`,`id`);--> statement-breakpoint
CREATE INDEX `mask_sender_time` ON `mask_messages` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `mask_rooms` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer NOT NULL
);
