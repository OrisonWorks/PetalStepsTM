#!/usr/bin/env python3
"""Load an Admin analytics snapshot into a rebuildable, read-only DuckDB mirror.

The snapshot is produced by Admin → Analytics from Google Sheets data. This
script never calls Apps Script and never writes back to the operational sheet.
"""

import argparse
import json
from pathlib import Path


REQUIRED_PRIVACY = {
    "customerContactsIncluded": False,
    "operationalRecordsMutated": False,
}


def load_snapshot(path: Path) -> dict:
    snapshot = json.loads(path.read_text(encoding="utf-8"))
    if snapshot.get("schemaVersion") != 1:
        raise ValueError("unsupported analytics snapshot schema")
    if snapshot.get("source") != "google-sheets-via-apps-script":
        raise ValueError("snapshot source is not the approved Google Sheets path")
    if snapshot.get("privacy") != REQUIRED_PRIVACY:
        raise ValueError("snapshot privacy contract failed")
    return snapshot


def mirror(snapshot: dict, output: Path) -> None:
    try:
        import duckdb
    except ImportError as exc:
        raise SystemExit("Install the optional mirror dependency first: pip install duckdb") from exc

    connection = duckdb.connect(str(output))
    try:
        connection.execute(
            """
            create table if not exists analytics_snapshots (
              generated_at varchar primary key,
              schema_version integer not null,
              window_days integer not null,
              source varchar not null,
              interest_taps integer not null,
              sold_pairs integer not null,
              restocks integer not null,
              open_leads integer not null,
              followup_updates integer not null,
              questions integer not null,
              payment_questions integer not null,
              unanswered_questions integer not null,
              receipt_count integer not null,
              receipt_revenue integer not null
            );
            create table if not exists analytics_demand_by_size (
              generated_at varchar not null,
              size varchar not null,
              taps integer not null,
              sold integer not null
            );
            create table if not exists analytics_demand_by_channel (
              generated_at varchar not null,
              channel varchar not null,
              events integer not null
            );
            """
        )
        generated_at = snapshot["generatedAt"]
        metrics = snapshot["metrics"]
        connection.execute("begin")
        connection.execute("delete from analytics_snapshots where generated_at = ?", [generated_at])
        connection.execute("delete from analytics_demand_by_size where generated_at = ?", [generated_at])
        connection.execute("delete from analytics_demand_by_channel where generated_at = ?", [generated_at])
        connection.execute(
            """
            insert or replace into analytics_snapshots values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                generated_at,
                snapshot["schemaVersion"],
                snapshot["windowDays"],
                snapshot["source"],
                metrics["interestTaps"],
                metrics["soldPairs"],
                metrics["restocks"],
                metrics["openLeads"],
                metrics["followupUpdates"],
                metrics["questions"],
                metrics["paymentQuestions"],
                metrics["unansweredQuestions"],
                metrics["receiptCount"],
                metrics["receiptRevenue"],
            ],
        )
        size_rows = [(generated_at, row["size"], row["taps"], row["sold"]) for row in snapshot["demandBySize"]]
        if size_rows:
            connection.executemany("insert into analytics_demand_by_size values (?, ?, ?, ?)", size_rows)
        channel_rows = [(generated_at, row["channel"], row["events"]) for row in snapshot["demandByChannel"]]
        if channel_rows:
            connection.executemany("insert into analytics_demand_by_channel values (?, ?, ?)", channel_rows)
        connection.execute("commit")
    except Exception:
        connection.execute("rollback")
        raise
    finally:
        connection.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="JSON exported from Admin → Analytics")
    parser.add_argument("--output", type=Path, default=Path("petalsteps-analytics.duckdb"))
    args = parser.parse_args()
    mirror(load_snapshot(args.snapshot), args.output)
    print(f"Loaded {args.snapshot} into {args.output}")


if __name__ == "__main__":
    main()
