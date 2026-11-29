/**
 * Content script: watches the page, and steps in.
 *
 *  - Safe: nothing is added to the page at all.
 *  - Caution: a calm banner (Shadow DOM, so the page cannot restyle it).
 *  - Tripped: a full-page pause.
 *
 * Rules this file keeps:
 *  - It never reads password fields. It reads the page's rendered text (what `innerText` returns, which leaves out hidden
 *    elements but includes text scrolled below the screen, where a scam can put its ask), and in webmail
 *    only the opened message.
 *  - Typed values are only ever tested locally (is this a card number?), never sent.
 *  - Every handler is wrapped: a Tripwire error must never break the host page.
 */
import '../../ui/tripwire.css';
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { followTextSize } from '../../ui/textSize';
import { createShadowRootUi, defineContentScript, type ContentScriptContext } from '#imports';
import { createScanScheduler, isGmail, isWebmail, readVisibleText } from '../../content/scan';
import { demoUrl } from '../../firebase/config';
import type { Trigger, Verdict } from '../../inference/schemas';
import { MAX_CHECK_MS } from '../../inference/timeouts';
import { HOLD_TRIGGERS } from '../../ui/hold';
import type { TransferAssessment, TransferInput } from '../../inference/router';
import { send, type AssessReply, type ToContent } from '../../messaging';
import { describeField, isCardField, mayInspectValue, valueIsCardNumber } from '../../tripwires/cardField';
import { addsNewPayee, isTransferField, transferContext } from '../../tripwires/transfer';
import { Banner } from '../../ui/Banner';
import { BANNER, GIFT_BUY, TRANSFER } from '../../ui/copy';
import { buysGiftCards } from '../../tripwires/giftPurchase';
import { applyLocale } from '../../ui/locale';
import { Pause } from '../../ui/Pause';

const MAX_TEXT = 40_000;
/** Where the practice pages live: the hosted demo, and a developer's own machine. */
const PRACTICE_HOSTS = new Set(['localhost', '127.0.0.1', safeHost(demoUrl)]);
function safeHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'localhost';
  }
}
const ACTION_COOLDOWN_MS = 8_000;
const GIFT_FIELD = /gift\s*-?\s*card|card\s*(?:pin|code)|claim\s*code|redemption\s*code|voucher\s*code|itunes|google\s*play\s*code|steam\s*(?:wallet|code)/i;
const WALLET_FIELD = /wallet|bitcoin|\bbtc\b|\beth(?:ereum)?\b|\busdt\b|crypto|recipient\s*address/i;

type View =
  | { kind: 'none' }
  | { kind: 'checking'; what: 'call' | 'card' | 'code' | 'click' }
  | { kind: 'banner'; verdict: Verdict }
  | { kind: 'pause'; verdict: Verdict };

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  allFrames: true,
  runAt: 'document_idle',
  cssInjectionMode: 'ui',
  main(ctx) {
    try {
      if (window.top === window) startTopFrame(ctx);
      else startSubFrame(ctx);
    } catch {
      // Never surface on the host page.
    }
  },
});

/** Embedded frames (payment iframes) only report that a card field was focused. */
function startSubFrame(ctx: ContentScriptContext): void {
  let told = 0;
  ctx.addEventListener(
    document,
    'focusin',
    (event) => {
      try {
        const el = event.target;
        if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
        if (!isCardField(describeField(el)) || Date.now() - told < ACTION_COOLDOWN_MS) return;
        told = Date.now();
        void send({ target: 'background', type: 'frame-card-intent' });
      } catch {
        /* ignore */
      }
    },
    { capture: true, passive: true },
  );
}

function startTopFrame(ctx: ContentScriptContext): void {
  const hostname = location.hostname;
  const gmail = isGmail(hostname);
  /** The browser's own language. When it is not English, the reasons are written in it. */
  let uiLanguage: string | undefined;
  try {
    uiLanguage = chrome.i18n.getUILanguage();
  } catch {
    uiLanguage = undefined;
  }
  // Banner, pause and reasons in the browser's language when Tripwire has it (English otherwise).
  const locale = applyLocale(uiLanguage);

  let view: View = { kind: 'none' };
  const listeners = new Set<() => void>();
  let last: Verdict | null = null;
  /** Page scans sent and not yet answered. */
  let scansInFlight = 0;
  let acknowledged = false;
  /** Held steps (gift cards, crypto, remote access) the person already waited out on this page. */
  const heldDone = new Set<Trigger>();
  let dismissed = false;
  let href = location.href;
  let unlock: (() => void) | null = null;
  let uiReady: Promise<{ shadowHost: HTMLElement }> | null = null;
  const lastAction = new Map<Trigger, number>();

  /** This exact page, without the query string (which can carry personal details). */
  const pageKey = () => location.origin + location.pathname + location.hash;

  const setView = (next: View) => {
    view = next;
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };

  /**
   * The caution banner pushes the page down by its own height instead of covering the site's header
   * (and follows it when "Why?" opens). The page's own top margin comes back when it closes.
   */
  function PushDown({ children }: { children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
      const banner = ref.current?.querySelector<HTMLElement>('.tw-banner');
      if (!banner) return;
      const root = document.documentElement;
      const before = root.style.getPropertyValue('margin-top');
      const priority = root.style.getPropertyPriority('margin-top');
      const apply = () => root.style.setProperty('margin-top', `${Math.ceil(banner.getBoundingClientRect().height) + 24}px`, 'important');
      apply();
      const watch = new ResizeObserver(apply);
      watch.observe(banner);
      return () => {
        watch.disconnect();
        if (before) root.style.setProperty('margin-top', before, priority);
        else root.style.removeProperty('margin-top');
      };
    }, []);
    return <div ref={ref}>{children}</div>;
  }

  function App() {
    const v = useSyncExternalStore(subscribe, () => view);
    if (v.kind === 'banner') return <PushDown><Banner verdict={v.verdict} onDismiss={dismiss} /></PushDown>;
    if (v.kind === 'checking') {
      return (
        <div className="tw tw-checking" role="status">
          {v.what === 'call' ? BANNER.checkingCall : v.what === 'card' ? BANNER.checkingCard : v.what === 'click' ? BANNER.checkingClick : BANNER.checkingCode}
        </div>
      );
    }
    if (v.kind === 'pause') {
      return (
        <div className="tw-overlay">
          <Pause heading="h2" verdict={v.verdict} onStop={stop} onContinue={proceed} onPhone={() => void send({ target: 'background', type: 'open-call' })} />
        </div>
      );
    }
    return null;
  }

  /** The UI is only attached to the page the first time there is something to say. */
  function ensureUi(): Promise<{ shadowHost: HTMLElement }> {
    uiReady ??= (async () => {
      loadFonts();
      const ui = await createShadowRootUi<Root>(ctx, {
        name: 'tripwire-ui',
        position: 'inline',
        anchor: 'body',
        append: 'last',
        isolateEvents: true,
        // The release build closes the shadow root, so the page's own scripts cannot read the pause
        // or the "what was sent" receipt. Development and test builds keep it open, because the
        // browser tests and the accessibility audit need to reach inside it.
        mode: import.meta.env.MODE === 'store' ? 'closed' : 'open',
        onMount(container) {
          // Bigger text if the person set their browser to it (the page's CSS cannot change this).
          followTextSize(container);
          const root = createRoot(container);
          root.render(<App />);
          return root;
        },
        onRemove(root) {
          root?.unmount();
        },
      });
      ui.mount();
      ui.shadowHost.lang = locale;
      return ui;
    })();
    return uiReady;
  }

  function lockPage(host: Element): void {
    if (unlock) return;
    const touched: Element[] = [];
    for (const el of Array.from(document.body.children)) {
      if (el === host || el.hasAttribute('inert')) continue;
      el.setAttribute('inert', '');
      touched.push(el);
    }
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    unlock = () => {
      touched.forEach((el) => el.removeAttribute('inert'));
      document.documentElement.style.overflow = previous;
      unlock = null;
    };
  }

  /** Like show(), but resolves once the view is on screen. */
  async function showNow(next: View): Promise<void> {
    const ui = await ensureUi();
    if (next.kind === 'pause') lockPage(ui.shadowHost);
    else unlock?.();
    setView(next);
  }

  function show(next: View): void {
    void ensureUi()
      .then((ui) => {
        if (next.kind === 'pause') lockPage(ui.shadowHost);
        else unlock?.();
        setView(next);
      })
      .catch(() => undefined);
  }

  // A hostile page can try to delete the warning or undo the lock. While something is
  // showing, put it back; if the page keeps fighting, hand the pause to an extension
  // page the site cannot touch.
  let tampering = 0;
  const SHOWN: [string, string][] = [
    ['display', 'block'], ['visibility', 'visible'], ['opacity', '1'], ['clip-path', 'none'],
    ['filter', 'none'], ['transform', 'none'], ['content-visibility', 'visible'],
  ];
  /** Hidden without being removed: invisible, see-through, clipped, filtered away or shrunk. */
  const hiddenByPage = (host: HTMLElement): boolean => {
    const cs = getComputedStyle(host);
    return (
      cs.display === 'none' || cs.visibility !== 'visible' || Number(cs.opacity) < 0.9 ||
      cs.clipPath !== 'none' || (cs.filter !== 'none' && cs.filter !== '') || (cs.transform !== 'none' && cs.transform !== '') ||
      cs.getPropertyValue('content-visibility') === 'hidden'
    );
  };
  /** The full-screen pause must be the top thing in the middle of the screen, not under something the page put on top. */
  const coveredByPage = (host: HTMLElement): boolean => {
    const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    return top !== null && top !== host && !host.contains(top);
  };
  const guard = setInterval(() => {
    if (view.kind === 'none' || !uiReady) return;
    void uiReady.then((ui) => {
      const host = ui.shadowHost;
      if (!host.isConnected || hiddenByPage(host) || (view.kind === 'pause' && coveredByPage(host))) {
        tampering += 1;
        host.removeAttribute('style');
        host.hidden = false;
        // Inline !important beats anything the page's own style sheets say.
        for (const [prop, value] of SHOWN) host.style.setProperty(prop, value, 'important');
        (document.body ?? document.documentElement).append(host);
      }
      if (view.kind === 'pause') {
        const unlocked = Array.from(document.body?.children ?? []).some((el) => el !== host && !el.hasAttribute('inert'));
        if (unlocked) {
          unlock?.();
          lockPage(host);
        }
        if (tampering >= 3) {
          tampering = 0;
          void send({ target: 'background', type: 'takeover', verdict: view.verdict, page: pageKey(), hostname });
        }
      }
    });
  }, 400);
  ctx.onInvalidated(() => clearInterval(guard));

  /**
   * While a held action waits for its check, say so. A check can take several seconds, and a
   * click that seems to do nothing looks broken. Shown only if the wait is long enough to notice.
   */
  function whileChecking<T>(what: 'call' | 'card' | 'code' | 'click', job: Promise<T>): Promise<T> {
    let done = false;
    const timer = setTimeout(() => {
      void ensureUi()
        .then(() => {
          if (!done && view.kind === 'none') setView({ kind: 'checking', what });
        })
        .catch(() => undefined);
    }, 350);
    return job.finally(() => {
      done = true;
      clearTimeout(timer);
      if (view.kind === 'checking') setView({ kind: 'none' });
    });
  }

  function hide(): void {
    unlock?.();
    if (view.kind !== 'none') setView({ kind: 'none' });
  }

  function dismiss(): void {
    dismissed = true;
    hide();
  }

  function report(verdict: Verdict, outcome: 'stopped' | 'continued') {
    return send({ target: 'background', type: 'outcome', scamType: verdict.scamType, trigger: verdict.trigger, outcome, hostname, page: pageKey() });
  }

  function stop(): void {
    if (view.kind !== 'pause') return;
    const verdict = view.verdict;
    void report(verdict, 'stopped').then(() => {
      if (gmail) {
        // Close the message rather than throwing the person out of their mailbox.
        hide();
        last = null;
        location.hash = '#inbox';
      } else {
        void send({ target: 'background', type: 'leave' });
      }
    });
  }

  function proceed(): void {
    if (view.kind !== 'pause') return;
    acknowledged = true;
    // A held step the person waited out stays allowed on this page.
    // (A transfer the person chose to go on with is never asked about again on this page, held or not.)
    if ((view.verdict.hold ?? HOLD_TRIGGERS.has(view.verdict.trigger)) || view.verdict.trigger === 'money_transfer') heldDone.add(view.verdict.trigger);
    void report(view.verdict, 'continued');
    hide();
  }

  /** A box for a password, card number or one-time code anywhere on the page. Only the fields' kind is read. */
  function hasSecretField(): boolean {
    return document.querySelector('input[type="password" i], input[autocomplete^="cc-" i], input[autocomplete="one-time-code" i]') !== null;
  }

  async function assess(trigger: Trigger, quick = false): Promise<AssessReply | null> {
    const text = readVisibleText().slice(0, MAX_TEXT);
    const reply = await send<AssessReply>({ target: 'background', type: 'assess', input: { text, hostname, trigger, language: uiLanguage, secretField: hasSecretField(), ...(quick ? { quick: true } : {}) }, page: pageKey() });
    return ctx.isValid ? reply : null;
  }

  /** A link that downloads a program: a remote-access tool by name, or an installer file. */
  function isDownloadLink(a: HTMLAnchorElement): boolean {
    const text = `${a.textContent ?? ''} ${a.getAttribute('href') ?? ''} ${a.getAttribute('download') ?? ''}`;
    return (
      a.hasAttribute('download') ||
      /\.(?:exe|msi|dmg|pkg|apk|bat|scr)(?:[?#]|$)/i.test(a.pathname) ||
      /remote (?:support|access|desktop|control)|support tool|anydesk|teamviewer|ultraviewer|screenconnect|logmein|quick ?assist/i.test(text)
    );
  }

  /**
   * An action that cannot be undone (a call, a download): the built-in rules answer at once, and a page
   * with clear signs is paused right away. Only if the rules are not sure is the model asked, while the
   * action waits. Resolves true if the action may go ahead.
   */
  async function rulesThenModel(trigger: Trigger, what: 'call' | 'click'): Promise<boolean> {
    const quick = await assess(trigger, true);
    if (quick?.verdict.state === 'tripped' && !quick.acknowledged) {
      await showNow({ kind: 'pause', verdict: quick.verdict });
      return false;
    }
    const reply = await whileChecking(what, assess(trigger));
    if (reply?.verdict.state === 'tripped' && !reply.acknowledged) {
      await showNow({ kind: 'pause', verdict: reply.verdict });
      return false;
    }
    return true;
  }

  // A download link is stopped on the page, before anything downloads (the browser's download pause
  // stays as a second net). After "I'm sure, continue" it goes through.
  const letThrough = new WeakSet<Element>();
  ctx.addEventListener(
    document,
    'click',
    (event) => {
      const a = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!a || !event.isTrusted || !isDownloadLink(a)) return;
      if (letThrough.has(a)) return void letThrough.delete(a);
      if (acknowledged || view.kind === 'pause') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void rulesThenModel('remote_download', 'click').then((go) => {
        if (!go || !a.isConnected) return;
        letThrough.add(a);
        a.click();
      });
    },
    { capture: true },
  );

  /**
   * While a check of this page is still running, a click on a link or button waits for it. Gemini Nano
   * takes a few seconds on a page with warning signs, and a person being rushed can click within them.
   * A scam gets the pause and the click never happens; anything else goes ahead on its own. On an
   * ordinary page the check answers in a fraction of a second, so nobody notices.
   */
  let pageCheck: Promise<unknown> | null = null;
  let firstScanDone: () => void = () => undefined;
  let heldClick = false;
  ctx.addEventListener(
    document,
    'click',
    (event) => {
      if (!pageCheck || heldClick || !event.isTrusted) return;
      const target = event.target instanceof Element ? event.target.closest('a[href], button, input[type=submit], input[type=button], [role=button]') : null;
      if (!target || target.closest('tripwire-ui')) return;
      if (target instanceof HTMLAnchorElement && (/^tel:/i.test(target.getAttribute('href') ?? '') || isDownloadLink(target))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      heldClick = true;
      void whileChecking('click', pageCheck).finally(() => {
        heldClick = false;
        // Only a page that was not paused gets the click back.
        if (view.kind !== 'pause' && target.isConnected) (target as HTMLElement).click();
      });
    },
    { capture: true },
  );

  async function onPageText(): Promise<void> {
    scansInFlight += 1;
    let settle: () => void = () => undefined;
    const check = new Promise<void>((done) => (settle = done));
    pageCheck = check;
    // A held click is let go only once the verdict is on screen, so a pause always wins the race.
    const release = () => {
      if (pageCheck === check) pageCheck = null;
      settle();
      firstScanDone();
    };
    // Gemini Nano can take 20 s or more on its first check after Chrome starts. If it has not answered
    // in 5 s (a normal check takes about 3), the built-in rules speak first (a caution at most); the model's verdict then replaces it.
    let answered = false;
    const early = setTimeout(() => {
      void assess('passive', true).then(async (q) => {
        if (answered || !q || view.kind !== 'none' || dismissed) return;
        if (q.verdict.state !== 'safe') await showNow({ kind: 'banner', verdict: q.verdict });
      });
    }, 5000);
    try {
      const reply = await assess('passive').finally(() => {
        answered = true;
        clearTimeout(early);
        scansInFlight -= 1;
      });
      if (!reply) return;
      last = reply.verdict;
      acknowledged = reply.acknowledged;
      if (view.kind === 'pause') return;
      const v = reply.verdict;
      if (v.state === 'tripped' && !acknowledged) await showNow({ kind: 'pause', verdict: v });
      else if (v.state !== 'safe' && !dismissed) await showNow({ kind: 'banner', verdict: v });
      else hide();
    } finally {
      release();
    }
  }

  /** The person is about to act. If the page already looked wrong, pause now; otherwise ask. */
  async function onAction(trigger: Trigger, event?: Event): Promise<void> {
    // "Continue" on a reading pause never waves through a step that is never safe: that still gets the hold.
    const needsHold = HOLD_TRIGGERS.has(trigger) && !heldDone.has(trigger);
    if ((acknowledged && !needsHold) || view.kind === 'pause') return;
    const now = Date.now();
    if (now - (lastAction.get(trigger) ?? 0) < ACTION_COOLDOWN_MS) return;
    lastAction.set(trigger, now);

    if (last && last.state !== 'safe') {
      event?.preventDefault();
      show({ kind: 'pause', verdict: { ...last, state: 'tripped', trigger } });
    }
    const reply = await assess(trigger);
    if (!reply || (acknowledged && !needsHold)) return;
    if (reply.acknowledged && !needsHold) {
      acknowledged = true;
      hide();
      return;
    }
    if (reply.verdict.state === 'tripped' || (needsHold && reply.verdict.state !== 'safe')) {
      show({ kind: 'pause', verdict: { ...reply.verdict, state: 'tripped', trigger } });
    }
  }

  /**
   * Money leaving the account. On a real bank page nothing looks wrong, so the moment decides:
   * a new payee, or a warning or a call check on this computer within the last hour.
   */
  async function onTransfer(newPayee: boolean, formText: string): Promise<void> {
    if (heldDone.has('money_transfer') || view.kind === 'pause') return;
    const now = Date.now();
    if (now - (lastAction.get('money_transfer') ?? 0) < ACTION_COOLDOWN_MS) return;
    lastAction.set('money_transfer', now);
    const recentHere = last !== null && last.state !== 'safe';
    // Even with nobody new and nothing risky on this page, a warning in another tab within the hour counts (the background knows).
    const input: TransferInput = { formText, hostname, newPayee, recentRisk: recentHere };
    const fallback: TransferAssessment = { firmness: recentHere || newPayee ? 'hold' : 'none', route: 'not_checked', redFlags: [], scamType: 'none', elapsedMs: 0 };
    const answer = await send<TransferAssessment>({ target: 'background', type: 'assess-transfer', input }).catch(() => null);
    // Anything but a well-formed answer (an error reply, a dropped message) gets the decision made here.
    const result = answer && (answer.firmness === 'hold' || answer.firmness === 'none') && typeof answer.route === 'string' ? answer : fallback;
    if (!ctx.isValid || (view as View).kind === 'pause' || result.firmness === 'none') return;
    const hold = result.firmness === 'hold';
    // Only a warning that really happened is named: the background says so explicitly.
    const recent = recentHere || result.recentRisk === true;
    // The model writes its reasons in English; in Spanish or French a fixed, translated reason is shown instead.
    const english = !/^(?:es|fr)(?:-|$)/i.test(navigator.language);
    const modelFlags = Array.isArray(result.redFlags) ? result.redFlags : [];
    const formFlags = modelFlags.length === 0 ? [] : english ? modelFlags : [TRANSFER.formSigns];
    // The strongest reason first: a warning this hour, then what the form itself says, then "someone new".
    const redFlags = [recent ? TRANSFER.recentWarning : '', ...formFlags, newPayee ? TRANSFER.newPayee : ''].filter(Boolean);
    show({
      kind: 'pause',
      verdict: {
        state: 'tripped', riskScore: 0, scamType: result.scamType !== 'none' ? result.scamType : recentHere && last ? last.scamType : 'none', redFlags,
        explanation: TRANSFER.explanation, confidence: 1, route: result.route, trigger: 'money_transfer', hold,
        bytesSentToCloud: 0, redactionCount: 0, failSafe: false, cloudUnreachable: false, promptVersion: '', elapsedMs: result.elapsedMs,
        ...(result.wrongSide ? { wrongSide: true } : {}),
      },
    });
  }

  /**
   * Gift cards worth $200 or more in the cart, at the moment of paying. The store is real; the story
   * ("buy the cards and read me the numbers") is told on the phone. Decided by the rules on this computer.
   */
  function onGiftPurchase(): boolean {
    if (heldDone.has('gift_card') || view.kind === 'pause') return false;
    if (!buysGiftCards((document.body?.innerText ?? '').slice(0, 20_000))) return false;
    show({
      kind: 'pause',
      verdict: {
        state: 'tripped', riskScore: 0, scamType: 'gift_card', redFlags: [GIFT_BUY.reason], explanation: GIFT_BUY.explanation,
        confidence: 1, route: 'not_checked', trigger: 'gift_card', hold: true, moment: 'gift_purchase',
        bytesSentToCloud: 0, redactionCount: 0, failSafe: false, cloudUnreachable: false, promptVersion: '', elapsedMs: 0,
      },
    });
    return true;
  }

  const scheduler = createScanScheduler(() => void onPageText().catch(() => undefined), { maxScans: isWebmail(hostname) ? 60 : 8 });

  ctx.addEventListener(
    document,
    'focusin',
    (event) => {
      try {
        const el = event.target;
        if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
        const info = describeField(el);
        if (info.type.toLowerCase() === 'password') return;
        // If this page has not been judged yet, or it changed since it was judged, the field is
        // held (read-only) until the check answers, so a card number, gift card code or wallet
        // address cannot be typed first. The check itself is bounded by the router's timeouts;
        // the cap here is only a backstop so a field is never stuck.
        const held = (trigger: Trigger, what: 'card' | 'code') => {
          const unjudged = !last || scansInFlight > 0 || scheduler.pending();
          const hold = unjudged && !acknowledged && !el.readOnly;
          if (hold) el.readOnly = true;
          const release = () => {
            if (hold) el.readOnly = false;
          };
          // Released only after the slowest possible check could have answered, plus a margin.
          const limit = setTimeout(release, MAX_CHECK_MS + 5_000);
          const check = onAction(trigger);
          void (hold ? whileChecking(what, check) : check).finally(() => {
            clearTimeout(limit);
            release();
          });
        };
        if (isCardField(info)) return void (onGiftPurchase() || held('card_entry', 'card'));
        const hay = [info.name, info.id, info.placeholder, info.ariaLabel, info.labelText].join(' ');
        if (GIFT_FIELD.test(hay)) return held('gift_card', 'code');
        if (WALLET_FIELD.test(hay)) return held('crypto_wire', 'code');
        const context = transferContext(el);
        if (isTransferField(info, context)) return void onTransfer(addsNewPayee(context), context);
      } catch {
        /* ignore */
      }
    },
    { capture: true, passive: true },
  );

  ctx.addEventListener(
    document,
    'input',
    (event) => {
      try {
        const el = event.target;
        if (!(el instanceof HTMLInputElement)) return;
        if (!mayInspectValue(el.type) || !valueIsCardNumber(el.value)) return;
        void onAction('card_entry');
      } catch {
        /* ignore */
      }
    },
    { capture: true, passive: true },
  );

  ctx.addEventListener(
    document,
    'click',
    (event) => {
      try {
        const target = event.target;
        const link = target instanceof Element ? target.closest<HTMLAnchorElement>('a[href^="tel:" i]') : null;
        if (!link) return;
        if (acknowledged || view.kind === 'pause') return;
        // Already checking for an earlier click: keep holding, do not start a second check.
        if (view.kind === 'checking') return void event.preventDefault();
        if (last && last.state !== 'safe') return void onAction('phone_call', event);
        // Hold the call until the page AS IT IS NOW has been checked, so the dialer cannot open first
        // (a page may have changed since it was last read).
        event.preventDefault();
        event.stopImmediatePropagation();
        const href = link.href;
        void rulesThenModel('phone_call', 'call').then((go) => {
          if (go) location.href = href;
        });
      } catch {
        /* ignore */
      }
    },
    { capture: true },
  );

  chrome.runtime.onMessage.addListener((msg: ToContent) => {
    if (msg?.target === 'content' && msg.type === 'card-intent-in-frame') void onAction('card_entry');
    return false;
  });

  // The hosted practice pages ask whether the extension is here before running their own copy.
  // Answered ONLY there: on any other site a page must not be able to find out that Tripwire is installed.
  if (PRACTICE_HOSTS.has(hostname)) {
    ctx.addEventListener(window, 'tripwire-ping', () => window.dispatchEvent(new CustomEvent('tripwire-pong')));
  }

  const observer = new MutationObserver(() => {
    if (location.href !== href) {
      // Same tab, new page (Gmail, single-page sites): start from a clean slate.
      href = location.href;
      dismissed = false;
      acknowledged = false;
      last = null;
      scheduler.reset(); // a single-page site gets a fresh scan budget for each page
      if (view.kind === 'banner') hide();
    }
    scheduler.request();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  ctx.addEventListener(document, 'visibilitychange', () => {
    if (!document.hidden) scheduler.request();
  });
  ctx.onInvalidated(() => {
    observer.disconnect();
    scheduler.stop();
    unlock?.();
  });

  // The first check starts a moment after the page loads. Until it has answered, a click waits too:
  // if no check has started after 1.5 s (a page with too little text), or after 10 s at most, clicks go free.
  let firstDone: () => void = () => undefined;
  pageCheck = new Promise<void>((done) => {
    firstDone = () => {
      done();
      if (pageCheck === firstCheck) pageCheck = null;
    };
  });
  const firstCheck = pageCheck;
  setTimeout(() => {
    if (scansInFlight === 0) firstDone();
  }, 1500);
  setTimeout(() => firstDone(), 10_000);
  firstScanDone = () => firstDone();
  scheduler.request();
}

/** Shadow DOM cannot declare fonts, so they are registered on the document. Falls back to system fonts. */
function loadFonts(): void {
  try {
    for (const weight of ['400', '700']) {
      const url = chrome.runtime.getURL(`/fonts/atkinson-${weight}.woff2`);
      const face = new FontFace('Atkinson Hyperlegible', `url(${url}) format('woff2')`, { weight, display: 'swap' });
      void face
        .load()
        .then((loaded) => document.fonts.add(loaded))
        .catch(() => undefined);
    }
  } catch {
    /* system fonts */
  }
}
