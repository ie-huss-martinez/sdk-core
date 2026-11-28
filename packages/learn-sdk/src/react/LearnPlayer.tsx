import { nestedHeadingLevel, toHeadingLevel } from "@hussmartinez/ui";
import {
  AnnouncerProvider,
  Button,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  Heading,
  HeadingLevelProvider,
  RotateLeftIcon,
  SkipForwardIcon,
  Toolbar,
  UiMessagesProvider,
  useAnnounce,
  useHeadingLevel,
  usePlatform,
} from "@hussmartinez/ui/react";
import {
  forwardRef,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { isLearnError } from "../core/errors/learn-error.js";
import type {
  LearnPlayer as LearnPlayerSession,
  LearnPlayerSnapshot,
} from "../core/session/player.js";
import type { LearnPlayerMessages } from "../features/player/player-messages.js";
import { classes } from "../features/player/roving.js";
import {
  type LearnPlayerProps,
  LearnPlayerProvider,
  usePlayerContext,
  usePlayerSnapshot,
} from "./player-context.js";

/**
 * What a ref to {@link LearnPlayer} can do.
 *
 * @public
 */
export interface LearnPlayerHandle {
  /** Checks the current answer, as the Check button does. */
  check(): void;
  /** Moves to the next exercise. */
  next(): void;
  /** Starts the exercises again, from a new session. Recorded attempts stay recorded. */
  reset(): void;
}

const ICONS: Readonly<Record<string, ReactNode>> = {
  check: <CheckIcon aria-hidden="true" />,
  "chevron-left": <ChevronLeftIcon aria-hidden="true" />,
  "chevron-right": <ChevronRightIcon aria-hidden="true" />,
  "rotate-left": <RotateLeftIcon aria-hidden="true" />,
  "skip-forward": <SkipForwardIcon aria-hidden="true" />,
};

/** Runs a tool, sending a `LearnError` to `onError` rather than out of an event handler. */
function useRunTool(
  player: LearnPlayerSession,
  snapshot: LearnPlayerSnapshot,
  onError: (error: unknown) => void,
) {
  const { tools } = usePlayerContext();
  return useCallback(
    (id: string): boolean => {
      const tool = tools.get(id);
      if (!tool || (tool.isEnabled && !tool.isEnabled({ snapshot }))) return false;
      try {
        void tool.run({ player });
      } catch (error) {
        onError(error);
      }
      return true;
    },
    [tools, player, snapshot, onError],
  );
}

function PlayerToolbar({
  run,
  snapshot,
}: {
  readonly run: (id: string) => boolean;
  readonly snapshot: LearnPlayerSnapshot;
}): ReactNode {
  const { tools, shortcuts, messages } = usePlayerContext();
  const platform = usePlatform();
  return (
    <Toolbar label={messages.t("player.toolbar")} className="hm-learn-toolbar">
      {tools.tools.map((tool) => {
        const label = messages.t(tool.label as "tools.check");
        const [keys] = shortcuts.describe(tool.id);
        const description = keys
          ? messages.t("player.withKeys", {
              label,
              keys: keys
                .map((part) =>
                  part.message ? messages.t(part.message as "keys.control") : part.value,
                )
                .join(platform === "apple" ? "" : "+"),
            })
          : undefined;
        return (
          <Button
            key={tool.id}
            variant={tool.id === "learn.check" ? "primary" : "secondary"}
            startIcon={ICONS[tool.icon]}
            disabled={!(tool.isEnabled?.({ snapshot }) ?? true)}
            // Focus stays on a button that a check disables (ADR 0005).
            focusableWhenDisabled
            aria-keyshortcuts={shortcuts.ariaKeyShortcuts(tool.id)}
            title={description}
            onClick={() => run(tool.id)}
          >
            {label}
          </Button>
        );
      })}
    </Toolbar>
  );
}

function Exercise({
  player,
  snapshot,
}: {
  readonly player: LearnPlayerSession;
  readonly snapshot: LearnPlayerSnapshot;
}): ReactNode {
  const { messages, profile, blocks, refocusRef } = usePlayerContext();
  const announce = useAnnounce();
  const exercise = snapshot.content.exercises[snapshot.position];
  const state = snapshot.exercises[snapshot.position];
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const level = useHeadingLevel();
  const shown = useRef(snapshot.position);

  // After moving, focus goes to the new exercise's heading (ADR 0005). The
  // heading can take focus only then: NVDA's browse mode moves focus to any
  // element that can take it, and a heading that always could was where its
  // first Tab landed, before the choices (#206).
  useEffect(() => {
    const element = heading.current;
    if (shown.current === snapshot.position || !element) return;
    shown.current = snapshot.position;
    element.tabIndex = -1;
    element.addEventListener("blur", () => element.removeAttribute("tabindex"), { once: true });
    element.focus();
  }, [snapshot.position]);

  // After a reset that took focus from inside the player, the first exercise's
  // heading takes it, as it does after moving (ADR 0005).
  useEffect(() => {
    const element = heading.current;
    if (!refocusRef.current || !element) return;
    refocusRef.current = false;
    element.tabIndex = -1;
    element.addEventListener("blur", () => element.removeAttribute("tabindex"), { once: true });
    element.focus();
  }, [refocusRef]);

  if (!exercise || !state) return null;
  const position = messages.t("player.position", {
    position: snapshot.position + 1,
    count: snapshot.exercises.length,
  });
  const Block = blocks[exercise.type];
  return (
    <article className="hm-learn-exercise" aria-labelledby={headingId}>
      <p className="hm-learn-position">{position}</p>
      <Heading ref={heading} id={headingId} className="hm-learn-title">
        {exercise.title ?? position}
      </Heading>
      {exercise.instructions && <p className="hm-learn-instructions">{exercise.instructions}</p>}
      {Block ? (
        // A host's block that renders a Heading nests under the title.
        <HeadingLevelProvider level={nestedHeadingLevel(level)}>
          <Block
            key={exercise.id}
            exercise={exercise}
            answer={state.draft}
            onAnswer={(answer) => player.answer(answer)}
            grade={state.grade}
            profile={profile}
            messages={messages}
            announce={announce}
          />
        </HeadingLevelProvider>
      ) : (
        <p className="hm-learn-unsupported">{messages.t("player.unsupported")}</p>
      )}
      {state.status === "checked" && state.grade && (
        <p
          className="hm-learn-result"
          data-hm-result={state.grade.score === state.grade.max ? "right" : "wrong"}
        >
          {state.grade.score === state.grade.max ? (
            <CheckIcon aria-hidden="true" />
          ) : (
            <CloseIcon aria-hidden="true" />
          )}
          <span>
            {messages.t("player.result", { score: state.grade.score, max: state.grade.max })}
          </span>
        </p>
      )}
      {state.status === "skipped" && (
        <p className="hm-learn-result">{messages.t("player.skipped")}</p>
      )}
    </article>
  );
}

/**
 * How long after a check its result is announced, in milliseconds. A check
 * redraws the exercise: every choice dims, and each item's verdict and the
 * result appear. VoiceOver in Safari says nothing of an announcement made
 * while that's drawn, though it says the same announcer's words for a
 * placed word, where little else changes. NVDA says both.
 */
const RESULT_ANNOUNCED_AFTER = 300;

function Session({
  player,
  className,
  root,
}: {
  readonly player: LearnPlayerSession;
  readonly className?: string | undefined;
  readonly root: RefObject<HTMLElement | null>;
}): ReactNode {
  const { messages, shortcuts, reportError } = usePlayerContext();
  const snapshot = usePlayerSnapshot(player) as LearnPlayerSnapshot;
  const announce = useAnnounce();
  const onError = useCallback(
    (error: unknown) => {
      if (!isLearnError(error)) throw error;
      announce(messages.error(error), { politeness: "assertive" });
      reportError(error);
    },
    [announce, messages, reportError],
  );
  const run = useRunTool(player, snapshot, onError);

  // Each check's result, and the summary, are announced (ADR 0005), a moment
  // after the checked exercise is drawn: see RESULT_ANNOUNCED_AFTER.
  const current = snapshot.exercises[snapshot.position];
  const announced = useRef<unknown>(null);
  useEffect(() => {
    if (current?.status !== "checked" || !current.grade || announced.current === current.grade)
      return;
    const { grade } = current;
    const timer = setTimeout(() => {
      announced.current = grade;
      announce(
        grade.score === grade.max
          ? messages.t("player.announceCorrect")
          : messages.t("player.announceResult", { score: grade.score, max: grade.max }),
      );
    }, RESULT_ANNOUNCED_AFTER);
    return () => clearTimeout(timer);
  }, [current, announce, messages]);
  const summary = snapshot.summary;
  useEffect(() => {
    if (!summary) return;
    // After the last check's result, which waits as long.
    const timer = setTimeout(
      () => announce(messages.t("player.summary", { score: summary.score, max: summary.max })),
      RESULT_ANNOUNCED_AFTER,
    );
    return () => clearTimeout(timer);
  }, [summary, announce, messages]);

  return (
    <section
      ref={root}
      className={classes("hm-learn-player", className)}
      aria-label={messages.t("player.label")}
      onKeyDown={(event) => {
        const id = shortcuts.match(event.nativeEvent, { root: event.currentTarget });
        if (id && run(id)) event.preventDefault();
      }}
    >
      <Exercise player={player} snapshot={snapshot} />
      {snapshot.save === "failed" && (
        <div className="hm-learn-save-failed">
          <p>{messages.t("player.saveFailed")}</p>
          <Button variant="secondary" size="small" onClick={() => player.retrySave()}>
            {messages.t("player.retrySave")}
          </Button>
        </div>
      )}
      {summary && (
        <div className="hm-learn-summary">
          <p>{messages.t("player.summary", { score: summary.score, max: summary.max })}</p>
          {summary.skipped > 0 && (
            <p>{messages.t("player.summarySkipped", { count: summary.skipped })}</p>
          )}
        </div>
      )}
      <PlayerToolbar run={run} snapshot={snapshot} />
    </section>
  );
}

/** Gives learners guidance for the content failure, without exposing developer text. */
function contentError(error: unknown, messages: LearnPlayerMessages): string {
  if (isLearnError(error, "UNSUPPORTED_FORMAT")) {
    if (error.details?.["reason"] === "unknown-format-version") {
      return messages.t("content.unknownFormatVersion");
    }
    if (error.details?.["reason"] === "unknown-format") {
      return messages.t("content.unknownFormat");
    }
  }
  if (isLearnError(error, "INVALID_DOCUMENT")) {
    return messages.t("content.invalidDocument");
  }
  return messages.error(error);
}

const Shell = /* @__PURE__ */ forwardRef<
  LearnPlayerHandle,
  { readonly className?: string | undefined }
>(function Shell({ className }, ref): ReactNode {
  const { player, error, messages, reset, refocusRef } = usePlayerContext();
  const root = useRef<HTMLElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      check: () => player?.check(),
      next: () => player?.next(),
      reset: () => {
        // Focus inside the player goes with the remount, so the new first exercise takes it.
        refocusRef.current = root.current?.contains(document.activeElement) ?? false;
        reset();
      },
    }),
    [player, reset, refocusRef],
  );
  return (
    // One Messages object for the SDK's text and ui's (sdk-core ADR 0046).
    <UiMessagesProvider messages={messages}>
      <AnnouncerProvider>
        {player ? (
          <Session player={player} className={className} root={root} />
        ) : (
          <section
            ref={root}
            className={classes("hm-learn-player", className)}
            aria-label={messages.t("player.label")}
          >
            <p role="alert" className="hm-learn-error">
              {contentError(error, messages)}
            </p>
          </section>
        )}
      </AnnouncerProvider>
    </UiMessagesProvider>
  );
});

/**
 * The learner's player (ADR 0001, ADR 0005, ADR 0007): one exercise at a
 * time, with Check, Next, Previous, Try again and Skip, keyboard shortcuts,
 * results that never rely on colour alone, and a polite live region for
 * placements and results.
 *
 * It reads `content` with `parseContent`, grades with `gradeAnswer`, and
 * records each check through `onProgress` and the `progressStore`, without
 * waiting for storage. Invalid content shows its error instead.
 *
 * @example
 * ```tsx
 * import "@hussmartinez/ui/styles.css";
 * import "@hussmartinez/learn-sdk/styles.css";
 * import { LearnPlayer } from "@hussmartinez/learn-sdk/react";
 *
 * <LearnPlayer content={content} profile={thai} onProgress={(change) => save(change)} />
 * ```
 *
 * @public
 */
export const LearnPlayer = /* @__PURE__ */ forwardRef<LearnPlayerHandle, LearnPlayerProps>(
  function LearnPlayer({ className, headingLevel, ...provider }, ref): ReactNode {
    // Reset starts a new session by remounting the provider.
    const [generation, setGeneration] = useState(0);
    const reset = useCallback(() => setGeneration((current) => current + 1), []);
    const refocusRef = useRef(false);
    return (
      <LearnPlayerProvider key={generation} reset={reset} refocusRef={refocusRef} {...provider}>
        <HeadingLevelProvider level={toHeadingLevel(headingLevel)}>
          <Shell ref={ref} className={className} />
        </HeadingLevelProvider>
      </LearnPlayerProvider>
    );
  },
);
