-- The counter survives account deletion. No marketing identifiers are stored.
CREATE TABLE IF NOT EXISTS launch_campaign (
  id INT NOT NULL PRIMARY KEY,
  claimed INT NOT NULL DEFAULT 0,
  startedAt BIGINT NOT NULL
);
INSERT INTO launch_campaign (id, claimed, startedAt)
VALUES (1, 0, FLOOR(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000))
ON DUPLICATE KEY UPDATE id = id;
CREATE TABLE IF NOT EXISTS checkout_orders (
  id VARCHAR(36) PRIMARY KEY,
  userId INT NULL,
  offer VARCHAR(16) NOT NULL,
  partner VARCHAR(64) NULL,
  agreement TEXT NOT NULL,
  consentAt BIGINT NOT NULL,
  sessionId VARCHAR(255) UNIQUE,
  status VARCHAR(16) NOT NULL,
  subscriptionId VARCHAR(128) NULL,
  INDEX checkout_by_user (userId, status)
);
