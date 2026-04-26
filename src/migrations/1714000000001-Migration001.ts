import { MigrationInterface, QueryRunner } from 'typeorm';

export class Migration0011714000000001 implements MigrationInterface {
  name = 'Migration0011714000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "employee_balance" (
        "id" varchar PRIMARY KEY NOT NULL,
        "employee_id" varchar NOT NULL,
        "location_id" varchar NOT NULL,
        "leave_type" varchar NOT NULL,
        "hcm_available_days" decimal(6,2) NOT NULL,
        "pending_days" decimal(6,2) NOT NULL,
        "hcm_last_synced_at" datetime NOT NULL,
        "version" integer NOT NULL DEFAULT (1),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now')),
        CONSTRAINT "uq_employee_balance_employee_location_leave" UNIQUE ("employee_id", "location_id", "leave_type")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "time_off_request" (
        "id" varchar PRIMARY KEY NOT NULL,
        "employee_id" varchar NOT NULL,
        "location_id" varchar NOT NULL,
        "leave_type" varchar NOT NULL,
        "requested_days" decimal(6,2) NOT NULL,
        "start_date" date NOT NULL,
        "end_date" date NOT NULL,
        "status" varchar NOT NULL,
        "manager_id" varchar,
        "manager_notes" text,
        "idempotency_key" varchar NOT NULL,
        "hcm_request_id" varchar,
        "hcm_response_code" varchar,
        "hcm_error_message" text,
        "retry_count" integer NOT NULL DEFAULT (0),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now')),
        CONSTRAINT "uq_time_off_request_idempotency_key" UNIQUE ("idempotency_key")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "time_off_request"`);
    await queryRunner.query(`DROP TABLE "employee_balance"`);
  }
}
