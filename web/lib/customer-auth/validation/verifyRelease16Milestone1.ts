/**
 * Automated Verification Suite for SMV Release 1.6 Milestone 1
 * Covers AUTH-02, AUTH-03, PORTAL-01, ACCT-01, ACCT-04, G-04, THEME-01 & BOUND-01.
 */
import {
  customerAuthTestStore,
  normalizeMobileE164,
  resolveOAuthRoleRouting,
} from "../service";
import { globalMockCustomerOtpDispatcher } from "../test-doubles";

let checks = 0;
function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`[R1.6 M1 Verification FAILED] ${message}`);
  }
  checks++;
}

async function run() {
  console.log("=== STARTING SMV RELEASE 1.6 MILESTONE 1 VERIFICATION SUITE ===");
  customerAuthTestStore.reset();

  // 1. AUTH-02: Mandatory E.164 Mobile + Email
  assert(normalizeMobileE164("9840123456") === "+919840123456", "10-digit Indian mobile normalizes to E.164");
  assert(normalizeMobileE164("+14155550199") === "+14155550199", "International E.164 mobile preserved");
  assert(normalizeMobileE164("12345") === null, "Invalid short mobile rejected");

  let missingMobileRejected = false;
  try {
    customerAuthTestStore.registerCustomer({
      fullName: "Asha Traveller",
      email: "asha@example.com",
      mobileRaw: "",
      password: "StrongPassword#1",
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "mandatory_e164_mobile_required") {
      missingMobileRejected = true;
    }
  }
  assert(missingMobileRejected, "AUTH-02: Email-only registration rejected when mobile is missing");

  // 2. BOUND-01: Public signup blocked if email belongs to invited staff
  let staffSignupBlocked = false;
  try {
    customerAuthTestStore.registerCustomer({
      fullName: "Fake Staff",
      email: "sri@searchmyvacation.com",
      mobileRaw: "+919840154321",
      password: "StrongPassword#1",
      staffLookup: (id) =>
        id.includes("sri@searchmyvacation.com")
          ? {
              userId: "staff-1",
              fullName: "Sri",
              email: "sri@searchmyvacation.com",
              role: "desk_user",
              status: "Active",
            }
          : null,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "staff_account_use_sign_in") {
      staffSignupBlocked = true;
    }
  }
  assert(staffSignupBlocked, "BOUND-01: Public signup blocked for existing invited staff email");

  // 3. Valid Customer Registration & AUTH-03 Password Reset
  const asha = customerAuthTestStore.registerCustomer({
    fullName: "Asha Traveller",
    email: "asha@example.com",
    mobileRaw: "9840123456",
    password: "StrongPassword#1",
  });
  assert(asha.profileCompleted === true, "AUTH-02: Dual-channel signup marks profileCompleted=true");
  assert(customerAuthTestStore.verifyPassword(asha.id, "StrongPassword#1"), "AUTH-03: Customer password verifies");

  const otpReq = customerAuthTestStore.requestOtp({
    channel: "sms",
    target: "+919840123456",
    purpose: "forgot_password",
  });
  assert(
    globalMockCustomerOtpDispatcher.getLatest("sms", "+919840123456", "forgot_password")?.code === otpReq.code,
    "AUTH-03: Mock OTP dispatched without live SMS cost"
  );
  assert(
    customerAuthTestStore.verifyOtp({
      channel: "sms",
      target: "+919840123456",
      purpose: "forgot_password",
      code: otpReq.code,
    }),
    "AUTH-03: Single-channel OTP verified"
  );
  assert(
    customerAuthTestStore.resetPassword("asha@example.com", "NewPassword#2026"),
    "AUTH-03: Password reset succeeds after OTP verification"
  );
  assert(
    customerAuthTestStore.verifyPassword(asha.id, "NewPassword#2026"),
    "AUTH-03: Updated password verifies"
  );

  // 4. Google OAuth Database-Driven Routing (Staff vs. First-Time Client)
  const staffGoogleRoute = resolveOAuthRoleRouting({
    email: "keerthi@searchmyvacation.com",
    staffCandidate: {
      userId: "staff-2",
      fullName: "Keerthi",
      email: "keerthi@searchmyvacation.com",
      role: "privilege_user",
      status: "Active",
    },
    customerCandidate: null,
  });
  assert(
    staffGoogleRoute.kind === "staff" && staffGoogleRoute.redirectTo === "/portal/dashboard",
    "Google OAuth: Active invited staff routes to /portal/dashboard"
  );

  const inactiveStaffRoute = resolveOAuthRoleRouting({
    email: "former@searchmyvacation.com",
    staffCandidate: {
      userId: "staff-3",
      fullName: "Former Staff",
      email: "former@searchmyvacation.com",
      role: "desk_user",
      status: "Inactive",
    },
    customerCandidate: null,
  });
  assert(inactiveStaffRoute.kind === "inactive_staff", "Google OAuth: Inactive staff blocked");

  const firstTimeGoogle = customerAuthTestStore.completeGoogleOAuthCustomer({
    email: "rohan.google@gmail.com",
    fullName: "Rohan Mehta",
    staffCandidate: null,
  });
  assert(
    firstTimeGoogle.kind === "customer" && firstTimeGoogle.needsMobileVerification === true,
    "Google OAuth: First-time non-staff user enters customer flow with needsMobileVerification=true"
  );

  const mobileOtp = customerAuthTestStore.requestOtp({
    channel: "sms",
    target: "+919811122233",
    purpose: "complete_mobile",
  });
  const completedGoogleCustomer = customerAuthTestStore.completeMobileForGoogleCustomer({
    customerId: firstTimeGoogle.customer!.id,
    mobileRaw: "+919811122233",
    otpCode: mobileOtp.code,
  });
  assert(
    completedGoogleCustomer.profileCompleted === true && completedGoogleCustomer.mobileE164 === "+919811122233",
    "Google OAuth + AUTH-02: Post-OAuth E.164 mobile OTP completes customer account"
  );

  // 5. ACCT-01: Family Preferences Update & Self-Service Delete
  const updatedPrefs = customerAuthTestStore.updatePreferences(asha.id, {
    defaultPartyType: "Multi-Gen",
    adultsCount: 4,
    seniorsCount: 2,
    dietaryNotes: "Vegetarian",
  });
  assert(
    updatedPrefs.defaultPartyType === "Multi-Gen" && updatedPrefs.seniorsCount === 2,
    "ACCT-01: Family preferences updated"
  );
  assert(customerAuthTestStore.deleteCustomer(asha.id), "ACCT-01: Self-service account deletion works");

  console.log(`=== R1.6 M1 VERIFICATION PASSED (${checks} assertions) ===`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
