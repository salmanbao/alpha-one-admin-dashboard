import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveInitials,
  validateAvatarFile,
  validatePasswordChange,
  validateProfileUpdate,
} from "./profile-helpers";

test("deriveInitials extracts up to two uppercase initials", () => {
  assert.equal(deriveInitials("Alex Rivera"), "AR");
  assert.equal(deriveInitials("  sarah   chen-wu "), "SC");
  assert.equal(deriveInitials("Trader"), "T");
  assert.equal(deriveInitials("   "), "U");
});

test("validateProfileUpdate rejects invalid names, emails, and phones", () => {
  assert.deepEqual(validateProfileUpdate({ fullName: "A" }), {
    ok: false,
    error: "Full name must be at least 2 characters.",
  });
  assert.deepEqual(
    validateProfileUpdate({ fullName: "Alex Rivera", email: "bad-email" }),
    { ok: false, error: "Please enter a valid email address." },
  );
  assert.deepEqual(
    validateProfileUpdate({ fullName: "Alex Rivera", phone: "123" }),
    { ok: false, error: "Phone number looks too short." },
  );
});

test("validateProfileUpdate trims valid fields", () => {
  assert.deepEqual(
    validateProfileUpdate({
      fullName: "  Alex Rivera  ",
      email: "  alex@apexmarkets.io ",
      phone: " +1 415 890 3319 ",
    }),
    {
      ok: true,
      fullName: "Alex Rivera",
      email: "alex@apexmarkets.io",
      phone: "+1 415 890 3319",
    },
  );
});

test("validatePasswordChange enforces length, complexity, confirmation, and difference", () => {
  assert.equal(
    validatePasswordChange({
      currentPassword: "",
      newPassword: "Password1",
      confirmPassword: "Password1",
    }).ok,
    false,
  );
  assert.equal(
    validatePasswordChange({
      currentPassword: "OldPassword1",
      newPassword: "short",
      confirmPassword: "short",
    }).ok,
    false,
  );
  assert.equal(
    validatePasswordChange({
      currentPassword: "OldPassword1",
      newPassword: "lowercase1",
      confirmPassword: "lowercase1",
    }).ok,
    false,
  );
  assert.equal(
    validatePasswordChange({
      currentPassword: "OldPassword1",
      newPassword: "NewPassword1",
      confirmPassword: "Mismatch1",
    }).ok,
    false,
  );
  assert.equal(
    validatePasswordChange({
      currentPassword: "SamePassword1",
      newPassword: "SamePassword1",
      confirmPassword: "SamePassword1",
    }).ok,
    false,
  );
  assert.deepEqual(
    validatePasswordChange({
      currentPassword: "OldPassword1",
      newPassword: "NewPassword2",
      confirmPassword: "NewPassword2",
    }),
    { ok: true },
  );
});

test("validateAvatarFile checks MIME type and byte limit", () => {
  assert.equal(validateAvatarFile({ type: "image/png", size: 1024 }).ok, true);
  assert.equal(validateAvatarFile({ type: "application/pdf", size: 1024 }).ok, false);
  assert.equal(validateAvatarFile({ type: "image/jpeg", size: 3 * 1024 * 1024 }).ok, false);
});
