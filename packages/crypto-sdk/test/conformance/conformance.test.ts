import { describeConformance } from "@hussmartinez/sdk-config/testing/conformance";
import {
  type CompareInput,
  type DigestInput,
  type PasswordInput,
  runCompare,
  runDigest,
  runPassword,
  runUuid,
  type UuidInput,
} from "./run.js";

/**
 * The conformance vectors (sdk-core ADR 0045, ADR 0070): the same files a
 * port in another language runs, checked here against crypto-sdk in Node,
 * whose Web Crypto is OpenSSL's. The digests' expected values are the
 * published known answers of FIPS 180-4 and RFC 6234, or OpenSSL's; the
 * rest were worked out from the rules the README and the TSDoc state, by an
 * independent implementation, never printed by this one.
 */

describeConformance<DigestInput>(
  new URL("../../conformance/hm-crypto-digest.json", import.meta.url),
  runDigest,
);

describeConformance<CompareInput>(
  new URL("../../conformance/hm-crypto-compare.json", import.meta.url),
  runCompare,
);

describeConformance<UuidInput>(
  new URL("../../conformance/hm-crypto-uuid.json", import.meta.url),
  runUuid,
);

describeConformance<PasswordInput>(
  new URL("../../conformance/hm-crypto-password.json", import.meta.url),
  runPassword,
);
