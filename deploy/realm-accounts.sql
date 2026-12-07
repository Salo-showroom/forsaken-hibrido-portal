CREATE TABLE IF NOT EXISTS fw_portal_identity (
    web_ref CHAR(64) CHARACTER SET ascii NOT NULL PRIMARY KEY,
    game_id INT NOT NULL UNIQUE,
    last_request CHAR(64) CHARACTER SET ascii NOT NULL
) ENGINE=InnoDB;
