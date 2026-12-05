import { createPageContent } from "@/utils/db";
import { state } from "./tracker";

interface ISavePageContent {
  tabId: number;
  data: {
    url: string;
    dom: string;
    title: string;
    description: string;
    content: string;
    markdown?: string;
  };
}

export async function savePageContent({
  tabId,
  data: { url, ...data },
}: ISavePageContent) {
  const visit = (await state.getValue()).tabs[tabId];
  if (!visit || visit.url !== url) return;
  await createPageContent({ visitId: visit.visitId, ...data });
}
