import DOMPurify from "dompurify";
import Defuddle, { type DefuddleResponse } from "defuddle/full";

function settled(quietMs = 1000, maxMs = 8000) {
  return new Promise<void>((resolve) => {
    let quiet = setTimeout(done, quietMs);
    const cap = setTimeout(done, maxMs);
    const observer = new MutationObserver(() => {
      clearTimeout(quiet);
      quiet = setTimeout(done, quietMs);
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    function done() {
      observer.disconnect();
      clearTimeout(quiet);
      clearTimeout(cap);
      resolve();
    }
  });
}

export default defineContentScript({
  matches: ["<all_urls>"],
  runAt: "document_idle",
  main(ctx) {
    async function readPage() {
      const url = location.href;

      if (isIgnoredUrl(url)) {
        return;
      }

      const cleanDom = DOMPurify.sanitize(document.documentElement.outerHTML, {
        WHOLE_DOCUMENT: true,
        FORBID_TAGS: [
          "script",
          "noscript",
          "iframe",
          "object",
          "embed",
          "video",
          "audio",
        ],
        FORBID_ATTR: ["srcset"],
        ADD_TAGS: ["style"],
        ALLOWED_URI_REGEXP: /^https?:\/\//i,
      });

      const defuddle = new Defuddle(document, {
        separateMarkdown: true,
      });
      const result: DefuddleResponse = defuddle.parse();

      await browser.runtime.sendMessage({
        type: "pagecontent",
        data: {
          url,
          dom: cleanDom,
          title: result.title,
          description: result.description,
          content: result.content,
          markdown: result.contentMarkdown,
        },
      });
    }

    const reportVisibility = () =>
      browser.runtime.sendMessage({
        type: "visibility",
        hidden: document.hidden,
      });
    reportVisibility();
    ctx.addEventListener(document, "visibilitychange", reportVisibility);

    readPage();

    ctx.addEventListener(window, "wxt:locationchange", async ({ newUrl }) => {
      await settled();
      if (location.href === newUrl.href) readPage();
    });
  },
});
