"use client";

import { ExternalLink, Info } from "lucide-react";
import {
  SECURITY_DATA_SOURCES,
  SECURITY_DATA_VERSION,
} from "@/data/security-sources";

export default function SecurityDataStatus() {
  return (
    <section className="mx-5 mb-3 rounded-xl border border-brand-border bg-brand-dark/30 p-3">
      <div className="flex items-start gap-2">
        <Info size={15} className="mt-0.5 shrink-0 text-accent-yellow" />
        <div>
          <p className="text-xs font-semibold text-gray-700">
            Datos provisionales
          </p>
          <p className="mt-1 text-[11px] leading-4 text-gray-400">
            Las manchas usan índices estimados del prototipo. Las fuentes
            oficiales están registradas para sustituirlos cuando haya datos
            georreferenciados validados.
          </p>
          <p className="mt-2 text-[10px] uppercase tracking-wider text-gray-500">
            {SECURITY_DATA_VERSION}
          </p>
        </div>
      </div>

      <details className="mt-3">
        <summary className="cursor-pointer text-[11px] font-semibold text-accent-green">
          Ver fuentes investigadas ({SECURITY_DATA_SOURCES.length})
        </summary>
        <ul className="mt-2 space-y-2">
          {SECURITY_DATA_SOURCES.map((source) => (
            <li key={source.name} className="text-[11px] leading-4">
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-gray-700 hover:text-accent-green"
              >
                {source.name}
                <ExternalLink size={10} />
              </a>
              <span className="ml-1 text-gray-500">· {source.organization}</span>
              <p className="text-gray-400">{source.purpose}</p>
              <p className="text-gray-500">
                Cobertura: {source.coverage}
                {source.status === "pending" ? " · integración pendiente" : ""}
              </p>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
