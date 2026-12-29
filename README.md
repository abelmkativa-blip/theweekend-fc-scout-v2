# theweekend-fc-scout-v2

TheWeekend FC SCOUT — Global Football Intelligence &amp; Talent Discovery Platform

## Player registration numbers

Before deploying the player API changes, inspect the existing D1 schema and
confirm that `registration_number`, `player_registration_sequence`, and
`assign_player_registration_number` do not already exist. Then review and apply
`migrations/0001_registration_numbers.sql` to the existing D1 database bound as
`DB`. This checkout does not include Cloudflare D1 credentials or schema
metadata, so the migration has not been applied to a live database.

The migration adds a nullable `registration_number` column and its unique
index, then creates a sequence row and insert trigger. Existing player rows and
their `fc_scout_id` values are not updated; their new registration number stays
`NULL`. New registrations receive six-digit values beginning at `000001`.

The sequence increment and registration-number assignment run in the same
SQLite insert-trigger transaction, so simultaneous inserts cannot claim the
same number. The API reads the assigned number back from D1 before reporting
success. Do not deploy the API change until the migration has been applied.
