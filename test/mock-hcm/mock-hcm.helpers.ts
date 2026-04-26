import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MockHcmModule } from './mock-hcm.module';
import { MockHcmService } from './mock-hcm.service';

let mockServiceRef: MockHcmService;

export async function startMockHcmServer(port: number): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [MockHcmModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  mockServiceRef = app.get(MockHcmService);
  await app.listen(port);
  return app;
}

export async function stopMockHcmServer(app: INestApplication): Promise<void> {
  if (app) {
    await app.close();
  }
}

export function setScenario(scenario: string): void {
  mockServiceRef.setScenario(scenario);
}

export function resetMockState(): void {
  mockServiceRef.resetMockState();
}
