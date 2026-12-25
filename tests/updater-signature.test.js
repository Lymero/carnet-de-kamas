import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { isSignedFor } from "../scripts/updater-signature.js";

const KEY_ID = Buffer.from("0011223344556677", "hex");
const encode = (algorithm, keyId, data) => {
  const line = Buffer.concat([Buffer.from(algorithm), keyId, data]).toString("base64");
  return Buffer.from(`untrusted comment: test\n${line}\n`).toString("base64");
};
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pubkey = encode("Ed", KEY_ID, publicKey.export({ format: "der", type: "spki" }).subarray(-32));
const installer = Buffer.from("the installer");
const hash = createHash("blake2b512").update(installer).digest();
const signature = encode("ED", KEY_ID, sign(null, hash, privateKey));

test("an installer signed with the updater key is accepted", () => {
  assert.equal(isSignedFor(installer, signature, pubkey), true);
  assert.equal(isSignedFor(installer, encode("Ed", KEY_ID, sign(null, installer, privateKey)), pubkey), true);
});

test("a changed installer, another key or a malformed signature is refused", () => {
  assert.equal(isSignedFor(Buffer.from("another file"), signature, pubkey), false);
  const other = generateKeyPairSync("ed25519").privateKey;
  assert.equal(isSignedFor(installer, encode("ED", KEY_ID, sign(null, hash, other)), pubkey), false);
  assert.equal(isSignedFor(installer, encode("ED", Buffer.alloc(8), sign(null, hash, privateKey)), pubkey), false);
  assert.equal(isSignedFor(installer, "", pubkey), false);
});
