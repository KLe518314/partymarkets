/**
 * Local registry of parties this browser created.
 * On-chain truth lives in the pm-AMM program (fetchAll*); this registry is
 * only bookmarks so a creator can find their parties again and share them.
 * Share links carry the PDA/ID in the URL, so they work without this registry.
 */

export type PartyRef = {
  kind: "market" | "vault" | "bet" | "group";
  id: number;
  pda: string;
  name: string;
  createdAt: number;
};

const KEY = "partymarkets-my-parties-v1";

export function loadMyParties(): PartyRef[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as PartyRef[];
  } catch {
    return [];
  }
}

export function saveMyParty(ref: PartyRef): PartyRef[] {
  const list = loadMyParties().filter((p) => !(p.kind === ref.kind && p.id === ref.id));
  list.unshift(ref);
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    // storage full/blocked: links still work, registry is only a bookmark
  }
  return list;
}

export function partyUrl(ref: Pick<PartyRef, "kind" | "id">): string {
  return `/${ref.kind}/${ref.id}`;
}
