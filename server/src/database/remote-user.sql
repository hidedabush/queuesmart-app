-- The account the hosted server (Render) uses to reach this laptop's MySQL
-- through the playit.gg tunnel. Root stays local-only. Run once, after
-- replacing CHANGE_ME with a long random password:
--
--   docker compose exec -T mysql mysql -uroot -pqueuesmart < src/database/remote-user.sql
--
-- (from server/). It only touches the queuesmart database and refuses
-- unencrypted connections.
CREATE USER IF NOT EXISTS 'queuesmart_app'@'%' IDENTIFIED BY 'CHANGE_ME' REQUIRE SSL;
GRANT SELECT, INSERT, UPDATE, DELETE ON queuesmart.* TO 'queuesmart_app'@'%';
FLUSH PRIVILEGES;
