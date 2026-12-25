import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { isSignedFor } from "../scripts/updater-signature.js";

const KEY_ID = Buffer.from("0011223344556677", "hex");
const encode = (algorithm, keyId, data) => {
  const line = Buffer.concat([Buffer.from(algorithm), keyId, data]).toString("base64");
  return Buffer.from(`untrusted comment: test\n${line}\n`).toString("base64");
};
/** A whole signature file: the data's signature, then the comment and a signature of both. */
const signatureOf = (algorithm, keyId, data, key, comment = "timestamp:1\tfile:setup.exe\tversion:3.8.0") => {
  const signed = sign(null, data, key);
  const both = sign(null, Buffer.concat([signed, Buffer.from(comment)]), key).toString("base64");
  const start = Buffer.from(encode(algorithm, keyId, signed), "base64").toString();
  return Buffer.from(`${start}trusted comment: ${comment}\n${both}\n`).toString("base64");
};
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pubkey = encode("Ed", KEY_ID, publicKey.export({ format: "der", type: "spki" }).subarray(-32));
const installer = Buffer.from("the installer");
const hash = createHash("blake2b512").update(installer).digest();
const signature = signatureOf("ED", KEY_ID, hash, privateKey);
const accepts = (file, sig) => isSignedFor(file, sig, pubkey, "3.8.0");

test("an installer signed with the updater key is accepted", () => {
  assert.equal(accepts(installer, signature), true);
  assert.equal(accepts(installer, signatureOf("Ed", KEY_ID, installer, privateKey)), true);
});

test("a changed installer, another key or a malformed signature is refused", () => {
  assert.equal(accepts(Buffer.from("another file"), signature), false);
  const other = generateKeyPairSync("ed25519").privateKey;
  assert.equal(accepts(installer, signatureOf("ED", KEY_ID, hash, other)), false);
  assert.equal(accepts(installer, signatureOf("ED", Buffer.alloc(8), hash, privateKey)), false);
  assert.equal(accepts(installer, ""), false);
});

test("an older installer announced as a new version is refused", () => {
  const signedAs = (comment) => signatureOf("ED", KEY_ID, hash, privateKey, comment);
  assert.equal(accepts(installer, signedAs("timestamp:1\tfile:setup.exe\tversion:3.7.0")), false);
  assert.equal(accepts(installer, signedAs("timestamp:1\tfile:setup.exe")), false, "no version signed");
  // The version cannot be edited afterwards: it is signed too.
  const edited = Buffer.from(signedAs("version:3.7.0"), "base64").toString().replace("version:3.7.0", "version:3.8.0");
  assert.equal(accepts(installer, Buffer.from(edited).toString("base64")), false);
});
