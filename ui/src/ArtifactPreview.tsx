import React, { useState, useRef, useEffect } from "react";
import { Code2, Eye, Maximize2, Minimize2, Copy, Check } from "lucide-react";

export interface ArtifactProps {
  id: string;
  title?: string;
  type?: "html" | "react" | "vue" | "auto";
  code: string;
}

function buildSrcdoc(type: string, code: string): string {
  const tailwind = `<script src="https://cdn.tailwindcss.com"><\/script>`;
  const base = `<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:#fff;color:#111}</style>`;

  if (type === "react") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8">${base}${tailwind}
<script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"><\/script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"><\/script>
<script src="https://unpkg.com/@babel/standalone/babel.min.js"><\/script>
</head><body><div id="root"></div>
<script type="text/babel" data-presets="react">
${code}
const _rootEl = document.getElementById('root');
if (typeof App !== 'undefined') {
  ReactDOM.createRoot(_rootEl).render(React.createElement(App));
} else {
  _rootEl.textContent = 'No App component exported.';
}
<\/script></body></html>`;
  }

  if (type === "vue") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8">${base}${tailwind}
<script src="https://unpkg.com/vue@3/dist/vue.global.js"><\/script>
</head><body><div id="app"></div>
<script>
${code}
<\/script></body></html>`;
  }

  // html or auto — wrap if no doctype
  if (code.trimStart().toLowerCase().startsWith("<!doctype")) return code;
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${base}${tailwind}</head><body>${code}</body></html>`;
}

function detectType(code: string): "html" | "react" | "vue" {
  const t = code.trim();
  if (/<template[>\s]/i.test(t) || /createApp\(/.test(t)) return "vue";
  if (/function\s+App\s*\(/.test(t) || /const\s+App\s*=/.test(t) || /export\s+default/.test(t) || /jsx|tsx/.test(t)) return "react";
  return "html";
}

export function ArtifactPreview({ id, title, type = "auto", code }: ArtifactProps) {
  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const resolvedType = type === "auto" ? detectType(code) : type;
  const srcdoc = buildSrcdoc(resolvedType, code);

  const copy = () => {
    navigator.clipboard.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); });
  };

  const wrapCls = fullscreen
    ? "artifact-preview-wrap fullscreen"
    : "artifact-preview-wrap";

  return (
    <div className={wrapCls} data-artifact-id={id}>
      <div className="ap-header">
        <span className="ap-title">{title ?? id}</span>
        <span className="ap-type-badge">{resolvedType}</span>
        <div className="ap-tabs">
          <button className={`ap-tab${tab === "preview" ? " active" : ""}`} onClick={() => setTab("preview")}>
            <Eye size={11} /> Preview
          </button>
          <button className={`ap-tab${tab === "code" ? " active" : ""}`} onClick={() => setTab("code")}>
            <Code2 size={11} /> Code
          </button>
        </div>
        <div className="ap-actions">
          <button className="ap-action" title="Copy code" onClick={copy}>
            {copied ? <Check size={12} /> : <Copy size={12} />}
          </button>
          <button className="ap-action" title={fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={() => setFullscreen(f => !f)}>
            {fullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
        </div>
      </div>

      {tab === "preview" ? (
        <iframe
          ref={iframeRef}
          key={srcdoc}
          className="ap-frame"
          srcDoc={srcdoc}
          sandbox="allow-scripts allow-same-origin allow-forms"
          title={`Artifact: ${title ?? id}`}
        />
      ) : (
        <div className="ap-code-wrap">
          <pre className="ap-code"><code>{code}</code></pre>
        </div>
      )}
    </div>
  );
}
