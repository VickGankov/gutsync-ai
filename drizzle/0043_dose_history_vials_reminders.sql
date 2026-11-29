-- Schedule change history, vial tracking, and dose-day reminder preferences.
CREATE TABLE `dose_schedule_history` (
  `id` int AUTO_INCREMENT NOT NULL,
  `userId` int NOT NULL,
  `compoundKey` varchar(80) NOT NULL,
  `label` varchar(80) NOT NULL,
  `description` varchar(80) NOT NULL,
  `effectiveAt` bigint NOT NULL,
  CONSTRAINT `dose_schedule_history_id` PRIMARY KEY(`id`)
);
CREATE INDEX `dose_schedule_history_user` ON `dose_schedule_history` (`userId`, `effectiveAt`);
CREATE TABLE `dose_vials` (
  `id` int AUTO_INCREMENT NOT NULL,
  `userId` int NOT NULL,
  `compound` varchar(80) NOT NULL,
  `totalMcg` int NOT NULL,
  `mixedAt` bigint NOT NULL,
  `beyondUseDays` int NOT NULL,
  `label` varchar(60),
  `finishedAt` bigint,
  CONSTRAINT `dose_vials_id` PRIMARY KEY(`id`)
);
CREATE INDEX `dose_vials_user` ON `dose_vials` (`userId`);
ALTER TABLE `notification_prefs` ADD COLUMN `doseReminders` boolean NOT NULL DEFAULT false;
ALTER TABLE `notification_prefs` ADD COLUMN `doseReminderTime` varchar(5) NOT NULL DEFAULT '09:00';
