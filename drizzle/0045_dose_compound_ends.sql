-- A compound the person has finished (vial used up, protocol over). Hidden from the active cards and
-- dose reminders; logging a new dose of it later brings it back on its own.
CREATE TABLE `dose_compound_ends` (
  `id` int AUTO_INCREMENT NOT NULL,
  `userId` int NOT NULL,
  `compoundKey` varchar(80) NOT NULL,
  `endedAt` bigint NOT NULL,
  CONSTRAINT `dose_compound_ends_id` PRIMARY KEY(`id`)
);
CREATE UNIQUE INDEX `dose_compound_ends_user_compound` ON `dose_compound_ends` (`userId`, `compoundKey`);
