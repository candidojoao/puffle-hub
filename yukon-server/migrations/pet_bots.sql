-- puffle-hub: vínculo puffle -> bot (F2). Aplicar uma vez no banco `puffle_hub`:
--   mysql -u <user> -p puffle_hub < migrations/pet_bots.sql
-- Arquivo novo: o yukon.sql do upstream não é editado.
CREATE TABLE IF NOT EXISTS `pet_bots` (
  `petId` int(11) NOT NULL,
  `provider` varchar(20) NOT NULL COMMENT 'claude-code | codex | grok',
  `role` varchar(120) NOT NULL,
  `workdir` varchar(500) DEFAULT NULL,
  `config` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`config`)),
  `isMaestro` tinyint(1) NOT NULL DEFAULT 0,
  `displayLabel` varchar(40) DEFAULT NULL,
  `createdAt` timestamp NOT NULL DEFAULT current_timestamp(),
  `updatedAt` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`petId`),
  CONSTRAINT `pet_bots_ibfk_1` FOREIGN KEY (`petId`) REFERENCES `pets` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='puffle-hub: bot de cada puffle';

-- Chapéu do puffle (F6): desenhado em código no cliente (sem arte do jogo). Aplicar uma vez:
ALTER TABLE `pet_bots` ADD COLUMN IF NOT EXISTS `hat` varchar(20) DEFAULT NULL;
