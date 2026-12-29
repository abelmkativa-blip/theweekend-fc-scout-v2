import concurrent.futures
import pathlib
import sqlite3
import tempfile
import unittest
import uuid


ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATION = (ROOT / "migrations" / "0001_registration_numbers.sql").read_text()


class RegistrationMigrationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = pathlib.Path(self.temp_dir.name) / "players.sqlite"
        with sqlite3.connect(self.database_path) as database:
            database.executescript("""
                CREATE TABLE players (
                    id TEXT PRIMARY KEY NOT NULL,
                    fc_scout_id TEXT NOT NULL UNIQUE,
                    full_name TEXT NOT NULL,
                    nationality TEXT,
                    position TEXT
                );
                INSERT INTO players (
                    id, fc_scout_id, full_name, nationality, position
                ) VALUES (
                    'existing-player', 'FCS-EXISTING-ID', 'Existing Player',
                    'Namibia', 'Forward'
                );
            """)
            database.executescript(MIGRATION)

    def tearDown(self):
        self.temp_dir.cleanup()

    def _insert_player(self, index):
        with sqlite3.connect(self.database_path, timeout=30) as database:
            database.execute("PRAGMA busy_timeout = 30000")
            database.execute("""
                INSERT INTO players (
                    id, fc_scout_id, full_name, nationality, position
                ) VALUES (?, ?, ?, ?, ?)
            """, (
                str(uuid.uuid4()),
                "FCS-" + str(uuid.uuid4()).replace("-", "").upper(),
                "Concurrent " + str(index),
                "Namibia",
                "Midfielder",
            ))

    def test_existing_record_and_id_are_unchanged(self):
        with sqlite3.connect(self.database_path) as database:
            player = database.execute("""
                SELECT id, fc_scout_id, registration_number
                FROM players
                WHERE id = 'existing-player'
            """).fetchone()
        self.assertEqual(player, ("existing-player", "FCS-EXISTING-ID", None))

    def test_concurrent_inserts_are_sequential_and_unique(self):
        registration_count = 32
        with concurrent.futures.ThreadPoolExecutor(max_workers=16) as executor:
            list(executor.map(self._insert_player, range(registration_count)))

        with sqlite3.connect(self.database_path) as database:
            registrations = database.execute("""
                SELECT registration_number
                FROM players
                WHERE registration_number IS NOT NULL
                ORDER BY registration_number
            """).fetchall()
            self.assertEqual(database.execute("""
                SELECT COUNT(DISTINCT registration_number)
                FROM players
                WHERE registration_number IS NOT NULL
            """).fetchone()[0], registration_count)

        self.assertEqual(
            [registration[0] for registration in registrations],
            [f"{number:06d}" for number in range(1, registration_count + 1)],
        )

    def test_unique_index_rejects_duplicate_registration_number(self):
        self._insert_player(1)
        with sqlite3.connect(self.database_path) as database:
            with self.assertRaises(sqlite3.IntegrityError):
                database.execute("""
                    UPDATE players
                    SET registration_number = '000001'
                    WHERE id = 'existing-player'
                """)


if __name__ == "__main__":
    unittest.main()
