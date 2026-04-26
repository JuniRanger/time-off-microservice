export type HcmRequestDto = {
  employeeId: string;
  locationId: string;
  leaveType: string;
  requestedDays: number;
  startDate: string;
  endDate: string;
  requestedBy?: string;
};
