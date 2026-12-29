ALTER TABLE players ADD COLUMN registration_number TEXT;

CREATE UNIQUE INDEX players_registration_number_unique
ON players (registration_number)
WHERE registration_number IS NOT NULL;

CREATE TABLE player_registration_sequence (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_number INTEGER NOT NULL CHECK (next_number BETWEEN 1 AND 1000000)
);

INSERT INTO player_registration_sequence (id, next_number)
VALUES (1, 1);

CREATE TRIGGER assign_player_registration_number
AFTER INSERT ON players
BEGIN
  SELECT CASE
    WHEN (SELECT next_number FROM player_registration_sequence WHERE id = 1) > 999999
    THEN RAISE(ABORT, 'FC SCOUT registration numbers exhausted')
  END;

  UPDATE player_registration_sequence
  SET next_number = next_number + 1
  WHERE id = 1;

  UPDATE players
  SET registration_number = printf(
    '%06d',
    (SELECT next_number - 1 FROM player_registration_sequence WHERE id = 1)
  )
  WHERE id = NEW.id;
END;
