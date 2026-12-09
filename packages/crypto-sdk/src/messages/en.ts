import { defineMessages, type MessageValue, sdkCoreMessages } from "@hussmartinez/sdk-core";
import type { CryptoErrorCode } from "../core/errors/crypto-error.js";

/**
 * The crypto SDK's English message catalogue: sdk-core's messages, with
 * text for `UNSUPPORTED_ENVIRONMENT` that fits every platform the package
 * runs on, and says what usually causes it in a browser: a page that isn't
 * served over HTTPS.
 * Pass it to `createMessages` from `@hussmartinez/sdk-core`, with the host's
 * locale and overrides, and show `messages.error(error)` for a
 * {@link CryptoError}, never its `message` (sdk-core ADR 0019).
 *
 * @example
 * ```ts
 * const messages = createMessages(cryptoMessages, { locale: "en" });
 * messages.error(error);
 * // "This device can't make secure random values or hashes here. …"
 * ```
 *
 * @public
 */
export const cryptoMessages = /* @__PURE__ */ cryptoCatalogue();

/**
 * Builds {@link cryptoMessages}. A function, so the call can be marked free
 * of side effects: the spread of sdk-core's catalogue otherwise keeps the
 * text in every bundle that imports anything from this module's chunk
 * (sdk-core ADR 0056).
 */
function cryptoCatalogue() {
  return defineMessages({
    ...sdkCoreMessages,
    "errors.UNSUPPORTED_ENVIRONMENT":
      "This device can't make secure random values or hashes here. In a browser, open the page over HTTPS, or update the browser.",
  }) satisfies Record<`errors.${CryptoErrorCode}`, MessageValue>;
}
