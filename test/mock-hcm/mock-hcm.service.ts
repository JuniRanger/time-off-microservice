import { Injectable } from '@nestjs/common';

@Injectable()
export class MockHcmService {
  private scenario = 'success';
  private attempts = new Map<string, number>();

  setScenario(scenario: string): void {
    this.scenario = scenario;
  }

  getScenario(): string {
    return this.scenario;
  }

  resetMockState(): void {
    this.scenario = 'success';
    this.attempts.clear();
  }

  countAttempt(key: string): number {
    const current = (this.attempts.get(key) ?? 0) + 1;
    this.attempts.set(key, current);
    return current;
  }
}
