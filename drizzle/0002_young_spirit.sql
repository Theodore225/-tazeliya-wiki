ALTER TABLE `mask_messages` ADD `reply_to` integer;--> statement-breakpoint
ALTER TABLE `mask_messages` ADD `mentions` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `mask_rooms` ADD `hidden` integer DEFAULT false NOT NULL;