import { LeaveType } from '../enums/leave-type.enum';

export type BalanceResponse = {
  employeeId: string;
  locationId: string;
  leaveType: LeaveType;
  availableDays: number;
  pendingDays: number;
  hcmAvailableDays: number;
  lastSyncedAt: string;
  stale: boolean;
};
