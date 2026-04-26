import { MigrationInterface, QueryRunner } from 'typeorm';

export class Migration0031714000000003 implements MigrationInterface {
  name = 'Migration0031714000000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "idx_employee_balance_employee_id" ON "employee_balance" ("employee_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_employee_balance_location_id" ON "employee_balance" ("location_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_time_off_request_employee_status" ON "time_off_request" ("employee_id", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_time_off_request_manager_status" ON "time_off_request" ("manager_id", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_sync_log_status_started_at" ON "sync_log" ("status", "started_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_audit_event_entity_type_entity_id" ON "audit_event" ("entity_type", "entity_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_audit_event_created_at" ON "audit_event" ("created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_audit_event_created_at"`);
    await queryRunner.query(`DROP INDEX "idx_audit_event_entity_type_entity_id"`);
    await queryRunner.query(`DROP INDEX "idx_sync_log_status_started_at"`);
    await queryRunner.query(`DROP INDEX "idx_time_off_request_manager_status"`);
    await queryRunner.query(`DROP INDEX "idx_time_off_request_employee_status"`);
    await queryRunner.query(`DROP INDEX "idx_employee_balance_location_id"`);
    await queryRunner.query(`DROP INDEX "idx_employee_balance_employee_id"`);
  }
}
