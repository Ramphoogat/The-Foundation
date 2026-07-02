import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle, XCircle, Clock, RefreshCw, ChevronDown, ChevronUp } from "lucide-react";
import type { ApprovalRequest } from "@founder/shared";
import { api } from "../api";
import "./gatekeeper-debate.css";

type FilterTab = "pending" | "approved" | "rejected" | "all";

function timeAgo(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

function statusColor(status: ApprovalRequest["status"]): string {
  if (status === "pending") return "var(--warn)";
  if (status === "approved") return "var(--success)";
  return "var(--error)";
}

function ApprovalCard({ req, onResolved }: { req: ApprovalRequest; onResolved: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [editJson, setEditJson] = useState(JSON.stringify(req.input ?? {}, null, 2));
  const [note, setNote] = useState("");
  const [jsonErr, setJsonErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const resolve = useCallback(async (decision: "approve" | "reject") => {
    let input: Record<string, unknown> | undefined;
    if (decision === "approve") {
      try {
        input = JSON.parse(editJson);
        setJsonErr(null);
      } catch {
        setJsonErr("Invalid JSON — fix before approving");
        return;
      }
    }
    setBusy(true);
    try {
      await api.resolveApproval(req.id, decision, input, note || undefined);
      onResolved();
    } catch (e: any) {
      alert(e?.message ?? "Failed");
    } finally {
      setBusy(false);
    }
  }, [editJson, note, req.id, onResolved]);

  const isPending = req.status === "pending";

  return (
    <div className="approval-card" style={{ borderLeft: `3px solid ${statusColor(req.status)}` }}>
      <div className="approval-card-header" onClick={() => setExpanded(v => !v)} style={{ cursor: "pointer" }}>
        <div className="approval-card-title">
          <span className="approval-agent">{req.agentName}</span>
          <span className="approval-arrow">→</span>
          <span className="approval-tool">{req.toolName}</span>
        </div>
        <div className="approval-card-meta">
          <span className="approval-mission">{req.missionId.slice(0, 8)}</span>
          <span className="approval-time">{timeAgo(req.createdAt)}</span>
          <span className="approval-status" style={{ color: statusColor(req.status) }}>{req.status}</span>
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </div>
      </div>

      {expanded && (
        <div className="approval-card-body">
          <div className="approval-section-label">Tool input</div>
          {isPending ? (
            <>
              <textarea
                className="approval-json-editor"
                value={editJson}
                onChange={e => { setEditJson(e.target.value); setJsonErr(null); }}
                rows={Math.min(16, editJson.split("\n").length + 1)}
                spellCheck={false}
              />
              {jsonErr && <div className="approval-json-err">{jsonErr}</div>}
            </>
          ) : (
            <pre className="approval-json-pre">{JSON.stringify(req.input ?? {}, null, 2)}</pre>
          )}

          {req.note && (
            <>
              <div className="approval-section-label">Note</div>
              <div className="approval-note-text">{req.note}</div>
            </>
          )}

          {isPending && (
            <>
              <div className="approval-section-label">Note (optional)</div>
              <input
                className="approval-note-input"
                placeholder="Add a note..."
                value={note}
                onChange={e => setNote(e.target.value)}
              />
              <div className="approval-actions">
                <button
                  className="btn btn-success"
                  disabled={busy}
                  onClick={() => resolve("approve")}
                >
                  <CheckCircle size={14} /> Approve
                </button>
                <button
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() => resolve("reject")}
                >
                  <XCircle size={14} /> Reject
                </button>
              </div>
            </>
          )}

          {!isPending && req.resolvedAt && (
            <div className="approval-resolved">
              Resolved {timeAgo(req.resolvedAt)}
              {req.note ? ` · "${req.note}"` : ""}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function GatekeeperView() {
  const [items, setItems] = useState<ApprovalRequest[]>([]);
  const [tab, setTab] = useState<FilterTab>("pending");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api.approvals();
      setItems(data);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load approvals");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    pollRef.current = setInterval(load, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [load]);

  const filtered = items.filter(r => {
    if (tab === "all") return true;
    if (tab === "pending") return r.status === "pending";
    if (tab === "approved") return r.status === "approved";
    if (tab === "rejected") return r.status === "rejected";
    return true;
  });

  const counts = {
    pending: items.filter(r => r.status === "pending").length,
    approved: items.filter(r => r.status === "approved").length,
    rejected: items.filter(r => r.status === "rejected").length,
    all: items.length,
  };

  return (
    <div className="gatekeeper-view">
      <div className="gatekeeper-header">
        <div className="gatekeeper-title">
          <h2>Gatekeeper</h2>
          <p className="gatekeeper-subtitle">Review and approve pending tool calls from your agents</p>
        </div>
        <button className="gatekeeper-refresh" onClick={load} title="Refresh">
          <RefreshCw size={14} />
        </button>
      </div>

      <div className="gatekeeper-tabs">
        {(["pending", "approved", "rejected", "all"] as FilterTab[]).map(t => (
          <button
            key={t}
            className={`gatekeeper-tab ${tab === t ? "active" : ""}`}
            onClick={() => setTab(t)}
          >
            {t === "pending" && <Clock size={12} />}
            {t === "approved" && <CheckCircle size={12} />}
            {t === "rejected" && <XCircle size={12} />}
            {t.charAt(0).toUpperCase() + t.slice(1)}
            <span className="gatekeeper-tab-count">{counts[t]}</span>
          </button>
        ))}
      </div>

      {loading && <div className="gatekeeper-empty">Loading...</div>}
      {error && <div className="gatekeeper-error">{error}</div>}
      {!loading && !error && filtered.length === 0 && (
        <div className="gatekeeper-empty">
          {tab === "pending" ? "No pending approvals — agents are running freely." : "Nothing here yet."}
        </div>
      )}

      <div className="gatekeeper-list">
        {filtered.map(req => (
          <ApprovalCard key={req.id} req={req} onResolved={load} />
        ))}
      </div>
    </div>
  );
}
