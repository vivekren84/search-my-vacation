import type { CustomerOtpChannel, CustomerOtpPurpose } from "./types";

export interface DispatchedCustomerOtp {
  channel: CustomerOtpChannel;
  target: string;
  purpose: CustomerOtpPurpose;
  code: string;
  timestamp: string;
}

class MockCustomerOtpDispatcher {
  private log: DispatchedCustomerOtp[] = [];

  dispatch(entry: DispatchedCustomerOtp): void {
    this.log.push(entry);
  }

  getAll(): DispatchedCustomerOtp[] {
    return [...this.log];
  }

  getLatest(channel: CustomerOtpChannel, target: string, purpose: CustomerOtpPurpose): DispatchedCustomerOtp | undefined {
    for (let i = this.log.length - 1; i >= 0; i--) {
      const item = this.log[i];
      if (item.channel === channel && item.target === target && item.purpose === purpose) {
        return item;
      }
    }
    return undefined;
  }

  clear(): void {
    this.log = [];
  }
}

export const globalMockCustomerOtpDispatcher = new MockCustomerOtpDispatcher();
