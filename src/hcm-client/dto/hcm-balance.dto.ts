export type HcmBalanceDto = {
  employeeId: string;
  locationId: string;
  leaveType: string;
  availableDays: number;
  totalAssigned: number;
  usedDays: number;
  asOf: string;
};
