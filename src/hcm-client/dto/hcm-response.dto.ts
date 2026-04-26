export type HcmResponseDto = {
  hcmRequestId: string;
  status: string;
  remainingDays?: number;
  processedAt: string;
  idempotent?: boolean;
  availableDays?: number;
};
