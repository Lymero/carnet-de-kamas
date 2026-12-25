// Checks an installer against its updater signature as installed apps do, so a release
// signed with the wrong key is caught before it is published.
import { createHash, createPublicKey, verify } from "node:crypto";

/** What precedes a raw Ed25519 public key in its DER (SPKI) form. */
const ED25519_SPKI = Buffer.from("302a300506032b6570032100", "hex");

/**
 * A minisign file, itself base64-encoded by Tauri. Its second line holds the algorithm (2 bytes),
 * the key id (8) and the data. A signature goes on with a comment and a signature of both.
 */
function parse(/** @type {string} */ encoded) {
  const [, line = "", comment = "", commentSignature = ""] = Buffer.from(encoded.trim(), "base64")
    .toString("utf8")
    .split(/\r?\n/);
  const bytes = Buffer.from(line, "base64");
  return {
    algorithm: bytes.toString("latin1", 0, 2),
    keyId: bytes.toString("hex", 2, 10),
    data: bytes.subarray(10),
    comment: comment.replace(/^trusted comment: /, ""),
    commentSignature: Buffer.from(commentSignature, "base64"),
  };
}

/**
 * @param {Buffer} installer
 * @param {string} signature  the `.sig` file's text
 * @param {string} pubkey  `plugins.updater.pubkey` of tauri.conf.json
 * @param {string} version  the version the update feed announces for it
 * @returns {boolean} whether an app with that public key accepts the installer as that version
 */
export function isSignedFor(installer, signature, pubkey, version) {
  const key = parse(pubkey);
  const sig = parse(signature);
  if (sig.keyId !== key.keyId || key.data.length !== 32 || sig.data.length !== 64) return false;
  // "ED" signs the file's BLAKE2b hash, the older "Ed" the file itself.
  const message = sig.algorithm === "ED" ? createHash("blake2b512").update(installer).digest() : installer;
  const publicKey = createPublicKey({ key: Buffer.concat([ED25519_SPKI, key.data]), format: "der", type: "spki" });
  const signedComment = Buffer.concat([sig.data, Buffer.from(sig.comment)]);
  return (
    verify(null, message, publicKey, sig.data) &&
    verify(null, signedComment, publicKey, sig.commentSignature) &&
    sig.comment.split("\t").includes(`version:${version}`)
  );
}
