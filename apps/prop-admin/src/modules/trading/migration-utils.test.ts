import test from "node:test";
import assert from "node:assert/strict";
import {
  autoMapMigrationHeaders,
  countLinkedMigrationUsers,
  countMigrationUsers,
  normalizeMigrationRows,
  parseMigrationCsv,
  unresolvedMigrationIssues,
} from "./migration-utils";

test("migration CSV parser handles quoted commas, escaped quotes, and CRLF", () => {
  const parsed = parseMigrationCsv(
    'full_name,email,external_account_id\r\n"Avery, ""AJ"" Quinn",aj@example.com,legacy-1\r\n',
  );
  assert.equal(parsed.headers.length, 3);
  assert.equal(parsed.rows[0].full_name, 'Avery, "AJ" Quinn');
  assert.equal(parsed.rows[0].email, "aj@example.com");
});

test("migration CSV parser rejects duplicate headers and unclosed quotes", () => {
  assert.throws(() => parseMigrationCsv("email,Email\none@example.com,two@example.com"), /unique/);
  assert.throws(() => parseMigrationCsv('full_name,email\n"Avery,avery@example.com'), /unclosed/);
});

test("migration field mapping recognizes common provider export aliases", () => {
  assert.deepEqual(
    autoMapMigrationHeaders(["trader_name", "user_email", "account_id", "balance_usd"]),
    {
      fullName: "trader_name",
      email: "user_email",
      accountId: "account_id",
      balance: "balance_usd",
    },
  );
});

test("migration validation catches tenant email conflicts and duplicate account IDs", () => {
  const { headers, rows } = parseMigrationCsv([
    "full_name,email,external_account_id,balance,equity,currency",
    "Avery Quinn,avery@example.com,legacy-1,10000,10500,USD",
    "Morgan Lee,morgan@example.com,legacy-1,5000,5100,USD",
    "Existing Trader,known@example.com,legacy-3,1000,1000,USD",
  ].join("\n"));
  const mapped = autoMapMigrationHeaders(headers);
  const result = normalizeMigrationRows(rows, mapped, {
    traderProfiles: true,
    accountSnapshots: true,
    tradingSummary: false,
    kycStatus: false,
  }, new Map([["known@example.com", "existing-trader-1"]]));

  assert.match(result[0].issues.join(" "), /duplicated/);
  assert.match(result[1].issues.join(" "), /duplicated/);
  assert.match(result[2].issues.join(" "), /already belongs/);
  assert.equal(result[2].targetUserId, "existing-trader-1");
  assert.equal(countMigrationUsers(result), 3);
  result[2].action = "link";
  assert.equal(countLinkedMigrationUsers(result), 1);
  assert.deepEqual(unresolvedMigrationIssues(result[2], result), []);

  result[1].action = "skip";
  assert.equal(
    unresolvedMigrationIssues(result[0], result).some((issue) => issue.includes("account ID is duplicated")),
    false,
  );
});
