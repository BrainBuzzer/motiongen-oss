import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X } from "lucide-react";
import type { ScalarSample } from "@linkagelab/kinematics";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
  active?: boolean;
  compact?: boolean;
}

export function IconButton({ label, children, active = false, compact = false, className = "", ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      className={`icon-button ${active ? "is-active" : ""} ${compact ? "is-compact" : ""} ${className}`}
      aria-label={label}
      aria-pressed={active || undefined}
      title={label}
      {...props}
    >
      {children}
      {!compact && <span>{label}</span>}
    </button>
  );
}

interface ModalProps {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  footer?: ReactNode;
}

export function Modal({ title, eyebrow, children, onClose, wide = false, footer }: ModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const background = [document.querySelector<HTMLElement>(".skip-link"), document.querySelector<HTMLElement>(".topbar"), document.querySelector<HTMLElement>(".workspace")].filter((element): element is HTMLElement => Boolean(element));
    const priorStates = background.map((element) => ({ element, inert: element.inert, ariaHidden: element.getAttribute("aria-hidden") }));
    background.forEach((element) => { element.inert = true; element.setAttribute("aria-hidden", "true"); });
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
      if (event.key === "Tab") {
        const focusable = Array.from(cardRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])') ?? []).filter((element) => !element.hasAttribute("hidden"));
        const first = focusable[0];
        const last = focusable.at(-1);
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      priorStates.forEach(({ element, inert, ariaHidden }) => {
        element.inert = inert;
        if (ariaHidden === null) element.removeAttribute("aria-hidden");
        else element.setAttribute("aria-hidden", ariaHidden);
      });
      previous?.focus();
    };
  }, []);
  return (
    <div className="modal-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={cardRef} className={`modal-card ${wide ? "is-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header className="modal-header">
          <div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2 id="modal-title">{title}</h2></div>
          <button ref={closeRef} type="button" className="modal-close" aria-label={`Close ${title}`} onClick={onClose}><X size={20} /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </section>
    </div>
  );
}

interface FieldProps {
  label: string;
  children: ReactNode;
  hint?: string;
  inline?: boolean;
}

export function Field({ label, children, hint, inline = false }: FieldProps) {
  return (
    <label className={`field ${inline ? "is-inline" : ""}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

export function Toggle({ label, checked, onChange, disabled = false }: ToggleProps) {
  return (
    <label className="toggle-row">
      <span>{label}</span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.currentTarget.checked)} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

interface LineChartProps {
  title: string;
  unit: string;
  series: { label: string; color: string; samples: ScalarSample[] }[];
}

export function LineChart({ title, unit, series }: LineChartProps) {
  const id = useId();
  const all = series.flatMap((item) => item.samples);
  const values = all.map((sample) => sample.value).filter(Number.isFinite);
  const times = all.map((sample) => sample.time).filter(Number.isFinite);
  const minValue = Math.min(...values, 0);
  const maxValue = Math.max(...values, 1);
  const minTime = Math.min(...times, 0);
  const maxTime = Math.max(...times, 1);
  const valueSpan = Math.max(1e-9, maxValue - minValue);
  const timeSpan = Math.max(1e-9, maxTime - minTime);
  const path = (samples: ScalarSample[]) => samples.map((sample, index) => {
    const x = 42 + ((sample.time - minTime) / timeSpan) * 328;
    const y = 12 + (1 - (sample.value - minValue) / valueSpan) * 120;
    return `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join(" ");
  return (
    <figure className="line-chart" aria-labelledby={`${id}-title`}>
      <figcaption><strong id={`${id}-title`}>{title}</strong><span>{unit}</span></figcaption>
      <svg viewBox="0 0 390 164" role="img" aria-label={`${title}. Values range from ${minValue.toFixed(2)} to ${maxValue.toFixed(2)} ${unit}.`}>
        <g className="chart-grid">
          {[12, 42, 72, 102, 132].map((y) => <line key={y} x1="42" x2="370" y1={y} y2={y} />)}
        </g>
        <text x="4" y="18">{maxValue.toFixed(1)}</text>
        <text x="4" y="134">{minValue.toFixed(1)}</text>
        <text x="42" y="154">{minTime.toFixed(1)}s</text>
        <text x="344" y="154">{maxTime.toFixed(1)}s</text>
        {series.map((item) => <path key={item.label} d={path(item.samples)} fill="none" stroke={item.color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />)}
      </svg>
      <div className="chart-legend">{series.map((item) => <span key={item.label}><i style={{ background: item.color }} />{item.label}</span>)}</div>
    </figure>
  );
}
