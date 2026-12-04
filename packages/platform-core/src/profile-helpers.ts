export interface ProfileValidationInput {
  fullName: string;
  email?: string;
  phone?: string;
}

export type ProfileValidationResult =
  | { ok: true; fullName: string; email?: string; phone?: string }
  | { ok: false; error: string };

export interface PasswordChangeInput {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export type ValidationResult = { ok: true } | { ok: false; error: string };

/**
 * Derive two-letter uppercase initials from a display name.
 */
export function deriveInitials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "U";
}

/**
 * Validate personal profile fields shared across trader and admin portals.
 */
export function validateProfileUpdate(
  input: ProfileValidationInput,
): ProfileValidationResult {
  const fullName = input.fullName.trim();
  if (fullName.length < 2) {
    return { ok: false, error: "Full name must be at least 2 characters." };
  }

  const email = input.email?.trim();
  if (email !== undefined && email.length > 0) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: "Please enter a valid email address." };
    }
  } else if (input.email !== undefined) {
    return { ok: false, error: "Email address cannot be empty." };
  }

  const phone = input.phone?.trim();
  if (phone && phone.length < 6) {
    return { ok: false, error: "Phone number looks too short." };
  }

  return {
    ok: true,
    fullName,
    ...(email !== undefined ? { email } : {}),
    ...(phone !== undefined ? { phone } : {}),
  };
}

/**
 * Validate password update inputs cleanly on client-side settings forms.
 */
export function validatePasswordChange(
  input: PasswordChangeInput,
): ValidationResult {
  if (!input.currentPassword.trim()) {
    return { ok: false, error: "Enter your current password." };
  }
  if (input.newPassword.length < 8) {
    return { ok: false, error: "New password must be at least 8 characters." };
  }
  if (!/[A-Z]/.test(input.newPassword) || !/[0-9]/.test(input.newPassword)) {
    return {
      ok: false,
      error: "New password must include an uppercase letter and a number.",
    };
  }
  if (input.newPassword !== input.confirmPassword) {
    return { ok: false, error: "New passwords do not match." };
  }
  if (input.currentPassword === input.newPassword) {
    return {
      ok: false,
      error: "New password must be different from your current password.",
    };
  }
  return { ok: true };
}

/**
 * Validate client-side avatar image uploads.
 */
export function validateAvatarFile(
  file: { type: string; size: number },
  maxBytes = 2 * 1024 * 1024,
): ValidationResult {
  if (!file.type.startsWith("image/")) {
    return { ok: false, error: "Please select an image file (PNG, JPG, or WebP)." };
  }
  if (file.size > maxBytes) {
    return { ok: false, error: "Avatar image must be smaller than 2 MB." };
  }
  return { ok: true };
}
