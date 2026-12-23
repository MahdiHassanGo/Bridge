# Lost Deal Analysis demo fixture

Snapshot: 2026-12-19 00:00 Asia/Dhaka. All deals, stage changes, competitor names and rep notes are synthetic. Parent IDs refer to the supplied bridge_dummy_data_csv.zip snapshot. This fixture models lost opportunities; the same contact can have several opportunities with different outcomes.

## Reading the CSVs

UTF-8, comma delimiter, header row, standard double-quote escaping. Use a CSV reader that handles quoted multiline notes. Empty field = SQL NULL (never zero or the string 'NULL'). Timestamps use ISO 8601 with +06:00. Dates use YYYY-MM-DD, BDT amounts use two decimal places, and booleans are lowercase true/false. Preserve raw notes and competitor names; trim/case-fold a copy for search or grouping.

## Relationships and loading

Load into an isolated demo schema with the matching parent IDs from the original ZIP. Order: pipelines, pipeline_stages, lost_reasons, deals, deal_stage_history. Each filename corresponds to the table of the same name in docs/DATABASE_DESIGN.md section 4.3. The deals migration is a prerequisite for a PostgreSQL import. The stage history records entry into the first stage as well as subsequent transitions. The final history event agrees with the deal's current stage.

lost_reasons.id is GENERATED ALWAYS AS IDENTITY. In a populated environment resolve codes against existing lookup rows and remap deal references. For exact-ID fixture imports into empty tables, handle the identity column explicitly and advance its sequence afterwards. CSVs omit the existing parent tables and carry no login credentials.

## Expected results

- 100 deals, 454 history events. Before soft-delete filtering: lost = 60, open = 18, won = 22.
- With deleted_at IS NULL: lost = 58, open = 18, won = 22.
- Active lost deals by reason: budget = 11, competitor = 13, no_interest = 6, other = 5, pricing = 13, timing = 10.
- Active lost deals by local closing month: 2026-09 = 7, 2026-10 = 19, 2026-11 = 11, 2026-12 = 21.
- 49 distinct contacts across 58 active lost deals.
- 4 active lost deals have unknown amounts. Sum of recorded active lost amounts: BDT 79,015,175.00. This is recorded opportunity value, not revenue.
- Closed-deal loss rate uses lost / (lost + won), excluding open and soft-deleted deals.

## Deliberate edge cases

Some losses have a reason but no note, or an identified competitor decision without the supplier's name. Some competitors are entered in uppercase. Notes include commas, doubled CSV quotes, Bangla, Banglish, leading/trailing spaces and embedded newlines. Some deals have a known contact but no linked lead or company. Some owners, teams, forecast dates, and amounts are unknown. Team and rep scope should use the recorded deal ownership. Soft-deleted losses keep their history. Open deals have no close timestamp. A missing user or company is represented by NULL and never by a fabricated foreign key.

## Local setup

From backend/ use a local PostgreSQL 18 database named `bridge_demo`. Set
`DATABASE_URL` to its asyncpg URL and `SEED_PASSWORD` to your chosen demo
password. Keep `TEST_DATABASE_URL` on a separate disposable `bridge_test`.
The parent archive is an external input provided by the team.

```sh
python -m alembic upgrade head
python -m scripts.seed_lost_deals --validate-only --parents /path/to/bridge_dummy_data_csv.zip
python -m scripts.seed_lost_deals --dry-run --parents /path/to/bridge_dummy_data_csv.zip
python -m scripts.seed_lost_deals --apply --parents /path/to/bridge_dummy_data_csv.zip
```

The dry run rolls back all inserts. The importer maps lookup codes and stages to
the migrated defaults, preserves parent UUIDs and skips previously loaded IDs.
Use the All time filter on /lost-deals to reproduce the snapshot totals.
