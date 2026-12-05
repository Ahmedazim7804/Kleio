import DOMPurify from "dompurify";
import Defuddle, { type DefuddleResponse } from "defuddle/full";

export default defineContentScript({
  matches: ["<all_urls>"],
  runAt: "document_idle",
  main() {
    async function readPage() {
      const url = location.href;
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

      console.log(result.title);
      console.log(result.content);
      console.log(result.contentMarkdown);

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

    readPage();
  },
});
