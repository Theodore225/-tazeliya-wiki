CREATE TABLE `mask_room_identities` (
	`room_id` text NOT NULL,
	`member_id` text NOT NULL,
	`alias` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`room_id`, `member_id`),
	FOREIGN KEY (`room_id`) REFERENCES `mask_rooms`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `mask_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mask_room_alias` ON `mask_room_identities` (`room_id`,`alias`);--> statement-breakpoint
ALTER TABLE `mask_rooms` ADD `deleted_at` integer;--> statement-breakpoint
-- Preserve the single mask already used by members in existing conversations.
INSERT INTO mask_room_identities (room_id, member_id, alias, created_at)
SELECT m.room_id, m.member_id, m.alias, m.created_at
FROM mask_messages m
WHERE m.id = (SELECT MIN(first.id) FROM mask_messages first WHERE first.room_id=m.room_id AND first.member_id=m.member_id);
