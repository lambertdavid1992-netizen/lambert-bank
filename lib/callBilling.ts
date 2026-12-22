import { stamp, type CallKind } from "@/lib/socialUpgrade";

export type UnsettledCall = {
  callId: string;
  caller: string;
  callee: string;
  kind: CallKind;
  seconds: number;
  updatedAt?: number;
};

const KEY = "deez-unsettled-call";

export function rememberCall(call: UnsettledCall) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...call, updatedAt: Date.now() }));
  } catch {
    // Storage can be blocked in private browsing.
  }
}

function readCall(): UnsettledCall | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as UnsettledCall) : null;
  } catch {
    return null;
  }
}

function forgetCall(callId: string) {
  try {
    if (readCall()?.callId === callId) localStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked in private browsing.
  }
}

const settling = new Set<string>();

export async function settleCall(
  supabase: any,
  call: UnsettledCall
): Promise<{ error: string | null; cents: number; refund: number }> {
  if (settling.has(call.callId)) return { error: null, cents: 0, refund: 0 };
  const seconds = Math.max(0, Math.floor(call.seconds));
  settling.add(call.callId);
  try {
    const { data, error } = await supabase.rpc("settle_call", {
      p_callee: call.callee,
      p_call_id: call.callId,
      p_seconds: seconds,
      p_timestamp_str: stamp(),
    });
    if (error) return { error: error.message, cents: 0, refund: 0 };
    forgetCall(call.callId);
    const cents = Number(data?.cents) || 0;
    const refund = Number(data?.refund) || 0;
    if (cents > 0 || refund > 0) window.dispatchEvent(new CustomEvent("deez-paid"));
    return { error: null, cents, refund };
  } finally {
    settling.delete(call.callId);
  }
}

export async function settleLeftoverCall(supabase: any, username: string) {
  const call = readCall();
  if (!call || call.caller.toLowerCase() !== username.toLowerCase()) return;
  if (Date.now() - (call.updatedAt || 0) < 15_000) return;
  await settleCall(supabase, call);
}
