import { NextResponse } from "next/server";
import { parseSentence, type PartyKind } from "../../../lib/parse";

/**
 * Server-side parse of a party sentence. Today this is the same deterministic
 * rule parser the client runs — every field is parsed or labelled default.
 * An LLM polish step is wired in only when BOTH env vars are set:
 * OPENROUTER_API_KEY + OPENROUTER_MODEL (a free model id from the operator's
 * own verified pool). Without them the response says llm:false and the draft
 * is unchanged — the app never pretends an LLM ran.
 */
export async function POST(req: Request) {
  try {
    const { sentence, kind } = (await req.json()) as { sentence?: string; kind?: PartyKind };
    if (!sentence?.trim()) {
      return NextResponse.json({ draft: null, llm: false, reason: "Empty sentence." }, { status: 400 });
    }
    const draft = parseSentence(sentence, kind);
    const apiKey = process.env.OPENROUTER_API_KEY;
    const model = process.env.OPENROUTER_MODEL;
    if (!apiKey || !model) {
      return NextResponse.json({ draft, llm: false, reason: "LLM polish not configured (rule parser only)." });
    }
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: "Rewrite this prediction-market question as one clean English sentence, max 64 bytes, keeping the event, threshold and expiry exactly. Do not invent an expiry, threshold or source. Reply with the sentence only." },
            { role: "user", content: sentence },
          ],
          max_tokens: 120,
        }),
      });
      const body = await res.json();
      const polished = body?.choices?.[0]?.message?.content?.trim() as string | undefined;
      if (res.ok && polished) {
        const polishedDraft = parseSentence(polished, kind);
        return NextResponse.json({ draft: polishedDraft, llm: true, model });
      }
      return NextResponse.json({ draft, llm: false, reason: "LLM call failed — rule parser draft kept." });
    } catch {
      return NextResponse.json({ draft, llm: false, reason: "LLM unreachable — rule parser draft kept." });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ draft: null, llm: false, reason: msg.slice(0, 200) }, { status: 500 });
  }
}
