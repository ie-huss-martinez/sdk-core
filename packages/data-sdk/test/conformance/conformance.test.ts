import { describeConformance } from "@hussmartinez/sdk-config/testing/conformance";
import {
  type Base64Input,
  type JsonInput,
  runBase64,
  runJson,
  runTimestamp,
  runUrl,
  runUuid,
  type TimestampInput,
  type UrlInput,
  type UuidInput,
} from "./subjects.js";

/**
 * The conformance vectors (sdk-core ADR 0045, ADR 0070): the same files a
 * port in another language runs, checked here against data-sdk. Their
 * expected values were worked out by hand from the rules the README and the
 * TSDoc state, or taken from independent implementations (Python's json,
 * base64, urllib.parse, datetime and uuid), not printed by this implementation.
 */

describeConformance<JsonInput>(
  new URL("../../conformance/hm-data-json.json", import.meta.url),
  runJson,
);
describeConformance<Base64Input>(
  new URL("../../conformance/hm-data-base64.json", import.meta.url),
  runBase64,
);
describeConformance<UrlInput>(
  new URL("../../conformance/hm-data-url.json", import.meta.url),
  runUrl,
);
describeConformance<TimestampInput>(
  new URL("../../conformance/hm-data-timestamp.json", import.meta.url),
  runTimestamp,
);
describeConformance<UuidInput>(
  new URL("../../conformance/hm-data-uuid.json", import.meta.url),
  runUuid,
);
