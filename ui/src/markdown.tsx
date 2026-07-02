import React from "react";
import { ArtifactPreview } from "./ArtifactPreview";

// Minimal, safe-ish markdown → React renderer. Handles headings, fenced code, lists,
// bold, inline code and paragraphs — enough to display agent deliverables cleanly
// without pulling in a full markdown library. Input is escaped before formatting.

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function inline(s: string): string {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

// ── Artifact tag parser ──────────────────────────────────────────────────────
// Splits text into segments: plain text or <Artifact ...>…</Artifact> blocks.
type Segment = { kind: "text"; text: string } | { kind: "artifact"; id: string; title?: string; type?: string; code: string };

function splitArtifacts(text: string): Segment[] {
  const OPEN = /<Artifact\b([^>]*)>/gi;
  const CLOSE = /<\/Artifact>/i;
  const segments: Segment[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = OPEN.exec(text)) !== null) {
    const openStart = match.index;
    const openEnd = openStart + match[0].length;
    const attrs = match[1];

    const closeIdx = text.toLowerCase().indexOf("</artifact>", openEnd);
    if (closeIdx === -1) break;

    if (openStart > cursor) segments.push({ kind: "text", text: text.slice(cursor, openStart) });

    const code = text.slice(openEnd, closeIdx);
    const id = (attrs.match(/id="([^"]*)"/) ?? attrs.match(/id='([^']*)'/))?.[1] ?? `artifact-${segments.length}`;
    const title = (attrs.match(/title="([^"]*)"/) ?? attrs.match(/title='([^']*)'/))?.[1];
    const type = (attrs.match(/type="([^"]*)"/) ?? attrs.match(/type='([^']*)'/))?.[1];
    segments.push({ kind: "artifact", id, title, type: type as any, code });

    cursor = closeIdx + "</Artifact>".length;
    OPEN.lastIndex = cursor;
  }

  if (cursor < text.length) segments.push({ kind: "text", text: text.slice(cursor) });
  return segments;
}

export function Markdown({ text }: { text: string }) {
  const segments = splitArtifacts(text);
  if (segments.length > 1 || (segments.length === 1 && segments[0].kind === "artifact")) {
    return (
      <>
        {segments.map((seg, i) =>
          seg.kind === "artifact"
            ? <ArtifactPreview key={i} id={seg.id} title={seg.title} type={seg.type as any} code={seg.code.trim()} />
            : seg.text.trim() ? <MarkdownText key={i} text={seg.text} /> : null
        )}
      </>
    );
  }

  return <MarkdownText text={text} />;
}

function MarkdownText({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = text.split("\n");
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    // fenced code
    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3);
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) buf.push(lines[i++]);
      i++; // closing fence
      blocks.push(
        <pre key={key++} data-lang={lang}>
          <code>{buf.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    // headings
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      const Tag = (`h${h[1].length}` as "h1" | "h2" | "h3");
      blocks.push(<Tag key={key++} dangerouslySetInnerHTML={{ __html: inline(h[2]) }} />);
      i++;
      continue;
    }

    // lists
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && (/^\s*[-*]\s+/.test(lines[i]) || /^\s*\d+\.\s+/.test(lines[i]))) {
        items.push(lines[i].replace(/^\s*(?:[-*]|\d+\.)\s+/, ""));
        i++;
      }
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List key={key++}>
          {items.map((it, k) => (
            <li key={k} dangerouslySetInnerHTML={{ __html: inline(it) }} />
          ))}
        </List>,
      );
      continue;
    }

    // blank
    if (line.trim() === "") {
      i++;
      continue;
    }

    // paragraph (gather consecutive non-blank, non-special lines)
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !/^#{1,3}\s/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i++]);
    }
    blocks.push(<p key={key++} dangerouslySetInnerHTML={{ __html: inline(para.join(" ")) }} />);
  }

  return <>{blocks}</>;
}

