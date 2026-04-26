import { MigrationInterface, QueryRunner } from 'typeorm';

export class Migration0021714000000002 implements MigrationInterface {
  name = 'Migration0021714000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "balance_snapshot_log" (
        "id" varchar PRIMARY KEY NOT NULL,
        "employee_id" varchar NOT NULL,
        "location_id" varchar NOT NULL,
        "leave_type" varchar NOT NULL,
        "hcm_value" decimal(6,2) NOT NULL,
        "local_value" decimal(6,2) NOT NULL,
        "delta" decimal(6,2) NOT NULL,
        "source" varchar NOT NULL,
        "reason" varchar NOT NULL,
        "created_at" datetime NOT NULL DEFAULT (datetime('now'))
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "sync_log" (
        "id" varchar PRIMARY KEY NOT NULL,
        "batch_id" varchar NOT NULL,
        "sync_type" varchar NOT NULL,
        "triggered_by" varchar NOT NULL,
        "employee_id" varchar,
        "location_id" varchar,
        "generated_at" datetime NOT NULL,
        "records_received" integer NOT NULL DEFAULT (0),
        "records_updated" integer NOT NULL DEFAULT (0),
        "records_skipped" integer NOT NULL DEFAULT (0),
        "records_failed" integer NOT NULL DEFAULT (0),
        "status" varchar NOT NULL,
        "error_details" text,
        "started_at" datetime NOT NULL DEFAULT (datetime('now')),
        "completed_at" datetime,
        "duration_ms" integer,
        CONSTRAINT "uq_sync_log_batch_id" UNIQUE ("batch_id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "audit_event" (
        "id" varchar PRIMARY KEY NOT NULL,
        "entity_type" varchar NOT NULL,
        "entity_id" varchar NOT NULL,
        "event_type" varchar NOT NULL,
        "metadata" text NOT NULL,
        "created_at" datetime NOT NULL DEFAULT (datetime('now'))
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_event"`);
    await queryRunner.query(`DROP TABLE "sync_log"`);
    await queryRunner.query(`DROP TABLE "balance_snapshot_log"`);
  }
}
