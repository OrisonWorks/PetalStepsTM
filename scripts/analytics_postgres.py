#!/usr/bin/env python3
"""Load an Admin analytics snapshot into a rebuildable PostgreSQL mirror.

Google Sheets remains the operational source of truth. This importer only
accepts the privacy-limited Admin snapshot and never calls Apps Script or
writes back to the sheet. PostgreSQL transactions provide durable mirror
writes and WAL-backed recovery on the configured PostgreSQL server.
"""

import argparse
import os
from pathlib import Path

from analytics_mirror import load_snapshot


SCHEMA = """
create table if not exists analytics_snapshots (
  generated_at timestamptz primary key,
  schema_version integer not null,
  window_days integer not null,
  source text not null,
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
  generated_at timestamptz not null references analytics_snapshots(generated_at) on delete cascade,
  size text not null,
  taps integer not null,
  sold integer not null,
  primary key (generated_at, size)
);
create table if not exists analytics_demand_by_channel (
  generated_at timestamptz not null references analytics_snapshots(generated_at) on delete cascade,
  channel text not null,
  events integer not null,
  primary key (generated_at, channel)
);
"""


def mirror(snapshot: dict, dsn: str) -> None:
    try:
        import psycopg
    except ImportError as exc:
        raise SystemExit("Install the optional PostgreSQL dependency first: pip install 'psycopg[binary]'") from exc

    generated_at = snapshot["generatedAt"]
    metrics = snapshot["metrics"]
    with psycopg.connect(dsn) as connection:
        with connection.cursor() as cursor:
            cursor.execute(SCHEMA)
            cursor.execute("delete from analytics_demand_by_size where generated_at = %s", (generated_at,))
            cursor.execute("delete from analytics_demand_by_channel where generated_at = %s", (generated_at,))
            cursor.execute(
                """
                insert into analytics_snapshots (
                  generated_at, schema_version, window_days, source,
                  interest_taps, sold_pairs, restocks, open_leads,
                  followup_updates, questions, payment_questions,
                  unanswered_questions, receipt_count, receipt_revenue
                ) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                on conflict (generated_at) do update set
                  schema_version = excluded.schema_version,
                  window_days = excluded.window_days,
                  source = excluded.source,
                  interest_taps = excluded.interest_taps,
                  sold_pairs = excluded.sold_pairs,
                  restocks = excluded.restocks,
                  open_leads = excluded.open_leads,
                  followup_updates = excluded.followup_updates,
                  questions = excluded.questions,
                  payment_questions = excluded.payment_questions,
                  unanswered_questions = excluded.unanswered_questions,
                  receipt_count = excluded.receipt_count,
                  receipt_revenue = excluded.receipt_revenue
                """,
                (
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
                ),
            )
            size_rows = [(generated_at, row["size"], row["taps"], row["sold"]) for row in snapshot["demandBySize"]]
            if size_rows:
                cursor.executemany("insert into analytics_demand_by_size values (%s, %s, %s, %s)", size_rows)
            channel_rows = [(generated_at, row["channel"], row["events"]) for row in snapshot["demandByChannel"]]
            if channel_rows:
                cursor.executemany("insert into analytics_demand_by_channel values (%s, %s, %s)", channel_rows)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="JSON exported from Admin → Analytics")
    parser.add_argument("--dsn", default=os.environ.get("DATABASE_URL"), help="PostgreSQL DSN; defaults to DATABASE_URL")
    parser.add_argument("--validate-only", action="store_true", help="Validate the snapshot without connecting")
    args = parser.parse_args()
    snapshot = load_snapshot(args.snapshot)
    if args.validate_only:
        print(f"Validated {args.snapshot} (schema {snapshot['schemaVersion']}, generated {snapshot['generatedAt']})")
        return
    if not args.dsn:
        raise SystemExit("Provide --dsn or DATABASE_URL; the value is never printed")
    mirror(snapshot, args.dsn)
    print(f"Loaded {args.snapshot} into PostgreSQL")


if __name__ == "__main__":
    main()
